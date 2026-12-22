import React, { useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Image,
  RefreshControl,
  BackHandler,
} from 'react-native';
import { useWorkJobs, useWorkJob } from '../services/useWorkQueries';
import JobWorkflow from '../components/JobWorkflow';
import OfflineStatus from '../components/OfflineStatus';
import { canManage, localDate } from '../services/tenancy';
import DateTimePicker from '@react-native-community/datetimepicker';
import { QuarterHourPicker } from '../components/QuarterHourTimePicker';
import { timeLabel } from '../services/quarterHourTime';
import AddressValidationNotice from '../components/AddressValidationNotice';
import { formatSavedAddress, recordVersion } from '../services/addressValidation';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { GlassScreen, GlassCard, GlassButton, IconButton } from '../components/Glass';
import { BoundedScrollView } from '../components/MobileUI';
import { AuthContext } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { CustomerService, JobService, EstimateService } from '../services/firebase';
import { useJobResourceRefresh } from '../services/useJobResources';
import { formatPhone, displayPhone } from '../services/phoneFormat';
import { FONT_SIZES, SPACING, BUTTON_SIZES, BORDER_RADIUS, ICON_SIZES, CARD_SIZES, WIDTHS, HEIGHTS, hp, wp, rf } from '../constants/responsiveSizes';

// A job workspace is an ordinary view; native camera/gallery owns presentation.
function InlineJobPanel({ visible, keepMounted = false, label, priority = 10, children }) {
  const { palette } = useTheme();
  if (!visible && !keepMounted) return null;
  return <View accessibilityLabel={label} accessibilityViewIsModal={visible}
    accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
    pointerEvents={visible ? 'auto' : 'none'} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
      zIndex: priority, display: visible ? 'flex' : 'none', backgroundColor: palette.background }}>{children}</View>;
}

function ServiceAddressEditor({ address, editing, disabled, onEnable, onChange, validation, onUseSuggested, canUpdateCustomer, permanent, onPermanent, label = 'Service property address' }) {
  const { palette } = useTheme();
  return <GlassCard style={{ gap: 12 }}>
    <Text style={{ color: palette.text, fontWeight: '700' }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={address} editable={editing && !disabled} multiline
      placeholder="Street, city, state and ZIP code" placeholderTextColor={palette.secondary}
      onChangeText={value => { if (editing && !disabled) onChange(value); }}
      style={{ color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 60, opacity: editing ? 1 : 0.75 }} />
    {!editing && <GlassButton secondary title="Enable Editing" disabled={disabled} onPress={onEnable} />}
    <Text style={{ color: palette.secondary }}>The saved property is locked. Enable editing to use a different service address for this visit.</Text>
    {editing && canUpdateCustomer && <Pressable accessibilityRole="checkbox" accessibilityLabel="Update customer's saved address" accessibilityState={{ checked: permanent, disabled }} disabled={disabled} onPress={() => onPermanent(!permanent)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <Ionicons name={permanent ? 'checkbox' : 'square-outline'} size={24} color={palette.accent} />
      <Text style={{ color: palette.text, flex: 1 }}>Update customer's saved address</Text>
    </Pressable>}
    {editing && <Text style={{ color: palette.secondary }}>Changes apply to this visit only unless you choose to update the customer's saved address. Existing visits keep their recorded property.</Text>}
    <AddressValidationNotice validation={validation} onUseSuggested={onUseSuggested} editingEnabled={editing} disabled={disabled} />
  </GlassCard>;
}

const HomeScreen = ({ navigation, embedded = false, active = true, onInteractionChange, managementAction, onManagementActionHandled }) => {
  const { user, signOut, permissions, refreshUser } = useContext(AuthContext);
  const { colors: COLORS, palette, isDark } = useTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const managing = permissions.canManage;
  const { t } = useLanguage();
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showScheduleServiceModal, setShowScheduleServiceModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Schedule Service Form State
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [scheduleAddress, setScheduleAddress] = useState(''), [scheduleAddressEditing, setScheduleAddressEditing] = useState(false);
  const [scheduleAddressValidation, setScheduleAddressValidation] = useState(null), [scheduleError, setScheduleError] = useState('');
  const [saveScheduleCustomerAddress, setSaveScheduleCustomerAddress] = useState(false), [isScheduling, setIsScheduling] = useState(false);
  const scheduleCustomerVersion = useRef(null), scheduleSaving = useRef(false);
  const [selectedService, setSelectedService] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [duration, setDuration] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [notes, setNotes] = useState('');

  // Customer Form State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [editingCustomer, setEditingCustomer] = useState(null), [customerValidation, setCustomerValidation] = useState(null), [customerError, setCustomerError] = useState('');
  const [isSavingCustomer, setIsSavingCustomer] = useState(false), customerSaving = useRef(false), customerBase = useRef({ address: '', version: null });

  // Customer data from Firebase
  const [customers, setCustomers] = useState([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);

  // Job/Schedule data from Firebase
  const [activeFilter, setActiveFilter] = useState('day'); // 'day', 'week', 'month'
  const work = useWorkJobs(activeFilter, { enabled: active }), jobs = work.jobs, loadJobs = work.refreshWork;
  const jobsError = work.error?.message || (!work.canAccess ? 'Refresh your workspace to check your current access.' : ''), isLoadingJobs = work.isLoading;

  // Dropdown states
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [showServiceDropdown, setShowServiceDropdown] = useState(false);

  // One selected job owns the entire details/photo/completion workflow.
  const [selectedJob, setSelectedJob] = useState(null);
  const selectedWork = useWorkJob(selectedJob?.id, { enabled: active && !!selectedJob });
  const [jobInteraction, setJobInteraction] = useState({ busy: false, hasDraft: false });
  const jobInteractionRef = useRef(jobInteraction);
  const handledManagementAction = useRef(null);
  const onJobInteraction = useCallback(next => { jobInteractionRef.current = next; setJobInteraction(next); onInteractionChange?.(next); }, [onInteractionChange]);
  const closeJobWorkflow = useCallback(() => {
    setSelectedJob(null); setShowJobEditModal(false); setShowScheduleModal(true);
    jobInteractionRef.current = { busy: false, hasDraft: false }; setJobInteraction(jobInteractionRef.current);
  }, []);

  // Job editing states
  const [showJobEditModal, setShowJobEditModal] = useState(false);
  const [editJobData, setEditJobData] = useState({});
  const [isEditingJob, setIsEditingJob] = useState(false);
  const [jobAddressEditing, setJobAddressEditing] = useState(false), [jobAddressValidation, setJobAddressValidation] = useState(null), [jobEditError, setJobEditError] = useState('');
  const [saveJobCustomerAddress, setSaveJobCustomerAddress] = useState(false), jobEditBase = useRef({ address: '', version: null, customerVersion: null }), jobMutation = useRef(0), jobSaving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; jobMutation.current++; }; }, []);

  // Estimates states
  const [showEstimatesModal, setShowEstimatesModal] = useState(false);
  const [showCreateEstimateModal, setShowCreateEstimateModal] = useState(false);
  const [estimates, setEstimates] = useState([]);
  const [isLoadingEstimates, setIsLoadingEstimates] = useState(false);
  const [estimateData, setEstimateData] = useState({
    customerName: '',
    serviceType: '',
    scopeOfWork: '',
    materials: '',
    laborHours: '',
    laborRate: '',
    materialCost: '',
    totalCost: '',
    notes: ''
  });
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  // Date and time picker states
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [selectedDateTime, setSelectedDateTime] = useState(new Date());

  const photos = [];
  const routes = [];


  // Data availability checks
  const hasCustomers = customers.length > 0;
  const hasJobs = jobs.length > 0;
  const hasPhotos = photos.length > 0;
  const hasRoutes = routes.length > 0;

  // Form validation
  const isScheduleFormValid = () => {
    return selectedCustomerId && scheduleAddress.trim() && selectedService && selectedDate && selectedTime && duration;
  };

  const isCustomerFormValid = () => {
    return customerName.trim() && customerPhone.trim();
  };

  // Reset form when modal closes
  const resetScheduleForm = () => {
    setSelectedCustomer('');
    setSelectedCustomerId(''); setScheduleAddress(''); setScheduleAddressEditing(false); setScheduleAddressValidation(null); setScheduleError(''); setSaveScheduleCustomerAddress(false); scheduleCustomerVersion.current = null;
    setSelectedService('');
    setSelectedDate('');
    setSelectedTime('');
    setDuration('');
    setEstimatedCost('');
    setNotes('');
    setShowCustomerDropdown(false);
    setShowServiceDropdown(false);
  };

  const resetCustomerForm = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerEmail('');
    setEditingCustomer(null); setCustomerValidation(null); setCustomerError(''); customerBase.current = { address: '', version: null };
  };

  // Load customers from Firebase
  const loadCustomers = async ({ query = false } = {}) => {
    setIsLoadingCustomers(true);
    try {
      const result = await CustomerService.getCustomers();
      if (result.success) {
        setCustomers(result.customers);
        return result.customers;
      } else {
        if (query) throw Object.assign(new Error(result.error?.message || result.error || 'Failed to load customers'), { code: result.code || result.error?.code });
        Alert.alert('Error', 'Failed to load customers');
      }
    } catch (error) {
      if (query) throw error;
      Alert.alert('Error', 'Failed to load customers');
    } finally {
      setIsLoadingCustomers(false);
    }
  };
  const customerRead = useJobResourceRefresh('customers', user.id, loadCustomers, { enabled: active && managing });

  // Temporary read errors must not tear down a native picker or discard drafts.
  // Authoritatively confirmed membership loss closes private details; a resource
  // error is shown separately without declaring the company membership revoked.
  useEffect(() => {
    if (!selectedJob) return;
    const denied = selectedWork.accessStatus === 'revoked';
    const confirmed = selectedWork.dataChecked === true;
    if (!denied && !confirmed) return;
    const current = !denied && selectedWork.job;
    if (current) { if (current !== selectedJob) setSelectedJob(current); }
    else if (denied) {
      setSelectedJob(null); setShowJobEditModal(false); setShowScheduleModal(true);
    }
    // Missing list entries may be completed or outside the selected period.
    // A list snapshot is never authoritative evidence of revoked membership.
  }, [selectedWork.job, selectedWork.dataChecked, selectedWork.accessStatus, selectedJob]);

  useEffect(() => {
    if (!selectedJob && !showScheduleModal && !showScheduleServiceModal && !showCustomerModal && !showJobEditModal && !showTimePicker && !showDatePicker) return;
    const subscription = BackHandler?.addEventListener('hardwareBackPress', () => {
      if (showTimePicker) { setShowTimePicker(false); return true; }
      if (showDatePicker) { setShowDatePicker(false); return true; }
      if (customerSaving.current || scheduleSaving.current || jobSaving.current) return true;
      if (jobInteractionRef.current.busy || jobInteractionRef.current.hasDraft) {
        Alert.alert('Finish this job step', 'Save or discard the selected photo or completion draft before leaving.'); return true;
      }
      if (showCustomerModal) setShowCustomerModal(false);
      else if (showScheduleServiceModal) setShowScheduleServiceModal(false);
      else if (showJobEditModal) { jobMutation.current++; setShowJobEditModal(false); }
      else if (selectedJob) closeJobWorkflow();
      else setShowScheduleModal(false);
      return true;
    });
    return () => subscription?.remove();
  }, [selectedJob, showScheduleModal, showScheduleServiceModal, showCustomerModal, showJobEditModal, showTimePicker, showDatePicker, closeJobWorkflow]);

  const startCustomerEdit = customer => {
    if (customerSaving.current) return;
    const address = formatSavedAddress(customer);
    customerBase.current = { address, version: recordVersion(customer.updatedAt) };
    setEditingCustomer(customer.id); setCustomerName(customer.name || ''); setCustomerPhone(displayPhone(customer.phone));
    setCustomerAddress(address); setCustomerEmail(customer.email || ''); setCustomerError(''); setCustomerValidation(null);
  };

  const saveCustomer = async () => {
    if (customerSaving.current || !isCustomerFormValid()) return;
    customerSaving.current = true; setIsSavingCustomer(true); setCustomerError(''); setCustomerValidation(null);
    try {
      const customerData = { name: customerName.trim(), phone: customerPhone.trim(), email: customerEmail.trim() };
      if (!editingCustomer || customerAddress.trim() !== customerBase.current.address) Object.assign(customerData, {
        address: customerAddress.trim(), city: '', state: '', zipCode: '', postalCode: '',
      });
      const result = editingCustomer
        ? await CustomerService.updateCustomer(editingCustomer, customerData, customerBase.current.version)
        : await CustomerService.addCustomer(customerData);
      if (!mounted.current) return;
      if (result.success) {
        await loadCustomers();
        if (!mounted.current) return;
        Alert.alert('Success', editingCustomer ? 'Customer updated successfully.' : 'Customer added successfully.');
        resetCustomerForm();
      } else {
        setCustomerValidation(result.error?.addressValidation || null);
        setCustomerError(result.error?.message || 'Could not save the customer. Please try again.');
      }
    } catch (error) {
      if (mounted.current) setCustomerError(error.message || 'Could not save the customer. Please try again.');
    } finally {
      customerSaving.current = false;
      if (mounted.current) setIsSavingCustomer(false);
    }
  };

  const chooseCustomer = customer => {
    if (scheduleSaving.current) return;
    setSelectedCustomer(customer.name); setSelectedCustomerId(customer.id); setScheduleAddress(formatSavedAddress(customer));
    setScheduleAddressEditing(false); setSaveScheduleCustomerAddress(false); scheduleCustomerVersion.current = null;
    setScheduleAddressValidation(null); setScheduleError(''); setShowCustomerDropdown(false);
  };
  const scheduleCustomer = customers.find(customer => customer.id === selectedCustomerId);
  const editCustomer = customers.find(customer => customer.id === selectedJob?.customerId);
  const canSaveCustomerAddress = permissions.can?.('customers.manage') === true;
  const schedulePermanentAvailable = canSaveCustomerAddress && !!scheduleCustomer && scheduleAddress.trim() !== formatSavedAddress(scheduleCustomer);
  const editPermanentAvailable = canSaveCustomerAddress && !!editCustomer && (editJobData.address || '').trim() !== formatSavedAddress(editCustomer);
  const saveScheduledJob = async () => {
    if (scheduleSaving.current || !isScheduleFormValid()) return;
    scheduleSaving.current = true; setIsScheduling(true); setScheduleError(''); setScheduleAddressValidation(null);
    try {
      const jobData = { customerId: selectedCustomerId, customerName: selectedCustomer, customerPhone: scheduleCustomer?.phone || '',
        serviceType: selectedService, date: selectedDate, time: selectedTime, duration, estimatedCost: estimatedCost || null,
        notes: notes || '', address: scheduleAddress.trim(), serviceProperty: { address: scheduleAddress.trim() } };
      const options = saveScheduleCustomerAddress && schedulePermanentAvailable
        ? { saveCustomerAddress: true, expectedCustomerVersion: scheduleCustomerVersion.current } : undefined;
      const result = await JobService.addJob(jobData, options);
      if (!mounted.current) return;
      if (result.success) {
        if (result.customerAddressUpdated) await loadCustomers();
        if (!mounted.current) return;
        Alert.alert('Success', result.customerAddressUpdated ? 'Service scheduled and customer address updated.' : 'Service scheduled successfully.');
        resetScheduleForm(); setShowScheduleServiceModal(false); loadJobs();
      } else {
        setScheduleAddressValidation(result.error?.addressValidation || null);
        setScheduleError(result.error?.message || 'Could not schedule the service. Please try again.');
      }
    } catch (error) {
      if (mounted.current) setScheduleError(error.message || 'Could not schedule the service. Please try again.');
    } finally {
      scheduleSaving.current = false;
      if (mounted.current) setIsScheduling(false);
    }
  };

  // Delete customer from Firebase
  const deleteCustomerFromFirebase = async (customerId) => {
    try {
      const result = await CustomerService.deleteCustomer(customerId);
      if (result.success) {
        // Reload customers to get the updated list
        await loadCustomers();
        return true;
      } else {
        Alert.alert('Error', result.error.message);
        return false;
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to delete customer');
      return false;
    }
  };

  // Data check handlers
  const handleScheduleServicePress = () => {
    if (!canManage()) { Alert.alert('Manager access required', 'Ask your manager to make this change.'); return; }
    if (!hasCustomers) {
      Alert.alert(
        'No Customers Available',
        'You need to add customers before scheduling services. Would you like to add a customer now?',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Add Customer', 
            onPress: () => setShowCustomerModal(true)
          }
        ]
      );
      return;
    }
    setShowScheduleServiceModal(true);
  };

  const handleSchedulePress = () => {
    if (embedded) { navigation.navigate('schedule'); return; }
    // Always load jobs when opening schedule modal
    loadJobs();
    setShowScheduleModal(true);
  };


  const handleViewRoutesPress = () => {
    if (!hasRoutes) {
      Alert.alert(
        'No Routes Available',
        'You don\'t have any routes planned yet. Routes are created when you have multiple appointments in the same area.',
        [
          { text: 'OK', style: 'default' }
        ]
      );
      return;
    }
    Alert.alert('Routes', 'Route optimization functionality coming soon!');
  };

  // Helper function to get icon for service
  const getServiceIcon = (service) => {
    const serviceLower = service.toLowerCase();
    if (serviceLower.includes('pool') || serviceLower.includes('spa')) return 'pool';
    if (serviceLower.includes('pest') || serviceLower.includes('bug') || serviceLower.includes('ant') || serviceLower.includes('spider')) return 'bug-report';
    if (serviceLower.includes('electrical') || serviceLower.includes('lighting') || serviceLower.includes('fixture')) return 'electrical-services';
    if (serviceLower.includes('plumbing') || serviceLower.includes('faucet') || serviceLower.includes('toilet')) return 'plumbing';
    if (serviceLower.includes('carpentry') || serviceLower.includes('wood') || serviceLower.includes('deck')) return 'carpenter';
    if (serviceLower.includes('painting') || serviceLower.includes('paint')) return 'format-paint';
    if (serviceLower.includes('cleaning') || serviceLower.includes('maintenance')) return 'cleaning-services';
    if (serviceLower.includes('hvac') || serviceLower.includes('heating') || serviceLower.includes('cooling')) return 'ac-unit';
    if (serviceLower.includes('outdoor') || serviceLower.includes('yard') || serviceLower.includes('lawn')) return 'yard';
    if (serviceLower.includes('hauling') || serviceLower.includes('moving')) return 'local-shipping';
    return 'handyman';
  };

  // Helper function to get color for service
  const getServiceColor = (service) => {
    const serviceLower = service.toLowerCase();
    if (serviceLower.includes('pool') || serviceLower.includes('spa')) return COLORS.accent.pool;
    if (serviceLower.includes('pest') || serviceLower.includes('bug')) return COLORS.accent.pest;
    if (serviceLower.includes('electrical') || serviceLower.includes('lighting')) return COLORS.accent.blue;
    if (serviceLower.includes('plumbing')) return COLORS.accent.blue;
    if (serviceLower.includes('carpentry') || serviceLower.includes('wood')) return COLORS.accent.orange;
    if (serviceLower.includes('painting') || serviceLower.includes('paint')) return COLORS.accent.purple;
    if (serviceLower.includes('cleaning') || serviceLower.includes('maintenance')) return COLORS.accent.green;
    if (serviceLower.includes('hvac')) return COLORS.accent.blue;
    if (serviceLower.includes('outdoor') || serviceLower.includes('yard')) return COLORS.accent.green;
    if (serviceLower.includes('hauling') || serviceLower.includes('moving')) return COLORS.accent.orange;
    return COLORS.primary[500];
  };

  // Helper function to get description for service
  const getServiceDescription = (service) => {
    const serviceLower = service.toLowerCase();
    if (serviceLower.includes('pool') || serviceLower.includes('spa')) return 'Professional pool maintenance and cleaning services';
    if (serviceLower.includes('pest') || serviceLower.includes('bug')) return 'Comprehensive pest management solutions';
    if (serviceLower.includes('electrical') || serviceLower.includes('lighting')) return 'Electrical installation and repair services';
    if (serviceLower.includes('plumbing')) return 'Plumbing installation and repair services';
    if (serviceLower.includes('carpentry') || serviceLower.includes('wood')) return 'Custom carpentry and woodworking services';
    if (serviceLower.includes('painting') || serviceLower.includes('paint')) return 'Interior and exterior painting services';
    if (serviceLower.includes('cleaning') || serviceLower.includes('maintenance')) return 'Cleaning and maintenance services';
    if (serviceLower.includes('hvac')) return 'Heating, ventilation, and air conditioning services';
    if (serviceLower.includes('outdoor') || serviceLower.includes('yard')) return 'Outdoor and yard maintenance services';
    if (serviceLower.includes('hauling') || serviceLower.includes('moving')) return 'Hauling and moving assistance services';
    return 'Professional handyman services';
  };

  // Date and time picker handlers
  const handleDateChange = (event, selectedDate) => {
    // On Android, close immediately. On iOS, keep open until "Done" is pressed
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }

    if (selectedDate) {
      setSelectedDateTime(selectedDate);
      const dateString = localDate(selectedDate);
      setSelectedDate(dateString);

      // If we're in edit mode, update the edit job data
      if (showJobEditModal) {
        setEditJobData({...editJobData, date: dateString});
      }
    }
  };

  const closeDatePicker = () => setShowDatePicker(false);

  const handleTimeChange = time => {
    setSelectedTime(time);
    if (showJobEditModal) setEditJobData(previous => ({ ...previous, time }));
    setShowTimePicker(false);
  };

  const closeTimePicker = () => setShowTimePicker(false);
  const openDatePicker = () => { setShowTimePicker(false); setShowDatePicker(true); };
  const openTimePicker = () => { setShowDatePicker(false); setShowTimePicker(true); };

  // Job panels are ordinary views: no native presentation/dismissal race.
  const handleJobSelection = job => {
    if (jobInteractionRef.current.busy || jobInteractionRef.current.hasDraft) {
      Alert.alert('Finish this job step', 'Save or discard your current draft before opening another job.'); return;
    }
    setSelectedJob(job); setShowScheduleModal(false); setShowJobEditModal(false);
  };

  // Handle job editing
  const handleJobEdit = (job) => {
    if (!canManage()) { Alert.alert('Manager access required', 'Ask your manager to make this change.'); return; }
    if (jobSaving.current) return;
    const address = job.serviceProperty?.address || job.serviceProperty?.formattedAddress || formatSavedAddress(job);
    jobMutation.current++;
    jobEditBase.current = { id: job.id, address, version: recordVersion(job.updatedAt), customerVersion: null };
    setJobAddressEditing(false); setJobAddressValidation(null); setJobEditError(''); setSaveJobCustomerAddress(false);
    setSelectedJob(job);
    setEditJobData({
      address,
      customerName: job.customerName || '',
      serviceType: job.serviceType || '',
      date: job.date || '',
      time: job.time || '',
      duration: job.duration || '',
      estimatedCost: job.estimatedCost || '',
      notes: job.notes || '',
      status: job.status || 'scheduled'
    });
    setIsEditingJob(false);
    setShowJobEditModal(true);
  };

  // Save edited job
  const saveEditedJob = async () => {
    if (!selectedJob || jobSaving.current) return;
    const mutation = jobMutation.current;
    jobSaving.current = true; setIsEditingJob(true); setJobAddressValidation(null); setJobEditError('');

    try {
      const { address, ...updatedJobData } = editJobData;
      if (address.trim() !== jobEditBase.current.address || saveJobCustomerAddress && editPermanentAvailable) Object.assign(updatedJobData, {
        address: address.trim(), serviceProperty: { address: address.trim() }, city: '', state: '', zipCode: '', postalCode: '',
      });
      const options = saveJobCustomerAddress && editPermanentAvailable
        ? { saveCustomerAddress: true, expectedCustomerVersion: jobEditBase.current.customerVersion } : undefined;
      const result = await JobService.updateJob(jobEditBase.current.id, updatedJobData, jobEditBase.current.version, options);
      if (!mounted.current || mutation !== jobMutation.current) return;

      if (result.success) {
        if (result.customerAddressUpdated) await loadCustomers();
        if (!mounted.current || mutation !== jobMutation.current) return;
        Alert.alert('Success', result.customerAddressUpdated ? 'Job and customer address updated successfully.' : 'Job updated successfully.');
        setShowJobEditModal(false);
        loadJobs(); // Refresh the jobs list
      } else {
        setJobAddressValidation(result.error?.addressValidation || null);
        setJobEditError(result.error?.message || 'Could not update the job. Please try again.');
      }
    } catch (error) {
      if (mounted.current && mutation === jobMutation.current) setJobEditError(error.message || 'Could not update the job. Please try again.');
    } finally {
      jobSaving.current = false;
      if (mounted.current && mutation === jobMutation.current) setIsEditingJob(false);
    }
  };

  // Load estimates from Firebase
  const loadEstimates = async () => {
    setIsLoadingEstimates(true);
    try {
      const result = await EstimateService.getEstimates();

      if (result.success) {
        setEstimates(result.estimates);
        // Don't show error if no estimates exist yet - this is normal for new users
        if (result.estimates.length === 0) {
        }
      } else {
        console.error('EstimateService error:', result.error);
        // Only show error alert for actual errors, not empty results
        if (result.error.message !== 'Failed to fetch estimates') {
          Alert.alert('Error', result.error.message);
        }
        setEstimates([]);
      }
    } catch (error) {
      console.error('Load estimates error:', error);
      Alert.alert('Error', `Failed to load estimates: ${error.message}`);
      setEstimates([]);
    } finally {
      setIsLoadingEstimates(false);
    }
  };

  const handleEstimatesPress = () => {
    if (embedded) { navigation.navigate('estimates'); return; }
    if (!canManage()) { Alert.alert('Manager access required', 'Ask your manager to make this change.'); return; }
    loadEstimates();
    setShowEstimatesModal(true);
  };

  // Create new estimate
  const createEstimate = async () => {
    if (!estimateData.customerName || !estimateData.serviceType || !estimateData.scopeOfWork) {
      Alert.alert('Required Fields', 'Please fill in customer name, service type, and scope of work.');
      return;
    }

    try {
      const result = await EstimateService.addEstimate(estimateData);
      if (result.success) {
        Alert.alert('Success', 'Estimate created successfully!');
        setShowCreateEstimateModal(false);
        setEstimateData({
          customerName: '',
          serviceType: '',
          scopeOfWork: '',
          materials: '',
          laborHours: '',
          laborRate: '',
          materialCost: '',
          totalCost: '',
          notes: ''
        });
        loadEstimates(); // Refresh the list
      } else {
        Alert.alert('Error', result.error.message);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to create estimate');
    }
  };

  // Convert estimate to job
  const convertEstimateToJob = (estimate) => {
    Alert.alert(
      'Convert to Job',
      'This will create a new job from this estimate. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Convert', 
          onPress: () => {
            // TODO: Implement conversion logic
            Alert.alert('Success', 'Estimate converted to job successfully!');
          }
        }
      ]
    );
  };

  // Estimate templates
  const estimateTemplates = {
    'Pool Maintenance': {
      serviceType: 'Pool Maintenance',
      scopeOfWork: 'Weekly pool maintenance including:\n• Water testing and chemical balancing\n• Skimming and vacuuming\n• Filter cleaning and backwashing\n• Equipment inspection\n• Pool and deck cleaning',
      materials: 'Pool chemicals (chlorine, pH adjusters, algaecide), test strips, cleaning supplies',
      laborHours: '2',
      laborRate: '75',
      materialCost: '25',
      totalCost: '175',
      notes: 'Service includes weekly visits. Additional charges for equipment repairs or major cleaning.'
    },
    'Pest Control': {
      serviceType: 'Pest Control Treatment',
      scopeOfWork: 'Comprehensive pest control treatment including:\n• Interior and exterior inspection\n• Targeted treatment for identified pests\n• Preventive barrier treatment\n• Follow-up inspection and retreat if needed',
      materials: 'EPA-approved pesticides, bait stations, spray equipment, protective gear',
      laborHours: '1.5',
      laborRate: '85',
      materialCost: '45',
      totalCost: '172.50',
      notes: 'Treatment includes 30-day warranty. Follow-up visits available for additional fee.'
    },
    'General Handyman': {
      serviceType: 'General Handyman Services',
      scopeOfWork: 'Various repair and maintenance tasks including:\n• Minor plumbing repairs\n• Electrical fixture installation\n• Drywall patching and painting\n• Door and window adjustments\n• Furniture assembly',
      materials: 'Basic hardware, electrical components, plumbing parts, paint supplies',
      laborHours: '3',
      laborRate: '65',
      materialCost: '50',
      totalCost: '245',
      notes: 'Rate includes travel time. Additional materials will be quoted separately.'
    },
    'HVAC Service': {
      serviceType: 'HVAC Maintenance',
      scopeOfWork: 'HVAC system maintenance including:\n• Filter replacement\n• System cleaning and inspection\n• Thermostat calibration\n• Ductwork inspection\n• Performance testing',
      materials: 'Air filters, cleaning supplies, thermostat batteries, refrigerant (if needed)',
      laborHours: '2.5',
      laborRate: '90',
      materialCost: '75',
      totalCost: '300',
      notes: 'Service includes system performance report. Major repairs quoted separately.'
    }
  };

  // Apply template to estimate form
  const applyTemplate = (templateKey) => {
    const template = estimateTemplates[templateKey];
    if (template) {
      setEstimateData({
        ...estimateData,
        serviceType: template.serviceType,
        scopeOfWork: template.scopeOfWork,
        materials: template.materials,
        laborHours: template.laborHours,
        laborRate: template.laborRate,
        materialCost: template.materialCost,
        totalCost: template.totalCost,
        notes: template.notes
      });
      setShowTemplateModal(false);
    }
  };

  // Generate PDF for estimate
  const generatePDF = (estimate) => {
    Alert.alert(
      'Generate PDF',
      'PDF generation functionality will be implemented with a professional PDF library. This will create a formatted estimate document that can be shared with customers.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Generate', 
          onPress: () => {
            // TODO: Implement PDF generation with react-native-pdf-lib or similar
            Alert.alert('Success', 'PDF generation feature coming soon! This will create a professional estimate document.');
          }
        }
      ]
    );
  };

  // Schedule follow-up appointment
  const scheduleFollowUp = (job = selectedJob) => {
    if (!canManage()) { Alert.alert('Manager access required', 'Ask your manager to make this change.'); return; }
    if (!job) return;

    // Pre-populate the schedule service form with customer info
    resetScheduleForm();
    setSelectedCustomer(job.customerName);
    setSelectedCustomerId(job.customerId || '');
    setScheduleAddress(job.serviceProperty?.address || job.serviceProperty?.formattedAddress || formatSavedAddress(job));
    setSelectedService(job.serviceType);
    setNotes(`Follow-up for job completed on ${new Date().toLocaleDateString()}`);

    setSelectedJob(null);
    setShowScheduleServiceModal(true);
  };

  // Schedule and Route hand management actions to these established forms.
  // Consume each request once so polling/rerenders cannot reopen a closed form.
  useEffect(() => {
    if (!managementAction || handledManagementAction.current === managementAction.id) return;
    handledManagementAction.current = managementAction.id;
    const job = managementAction.job;
    const sameWorkspace = job && (job.companyId ? job.companyId === user.companyId : !user.companyId && job.userId === user.id);
    if (managing && canManage() && sameWorkspace && !jobInteractionRef.current.busy && !jobInteractionRef.current.hasDraft) {
      setShowMenuModal(false); setShowCustomerModal(false); setShowScheduleModal(false);
      setShowEstimatesModal(false); setShowCreateEstimateModal(false); setShowTemplateModal(false);
      setShowDatePicker(false); setShowTimePicker(false); setShowJobEditModal(false); setShowScheduleServiceModal(false);
      if (managementAction.kind === 'edit') handleJobEdit(job);
      else if (managementAction.kind === 'follow-up' && job.status === 'completed') scheduleFollowUp(job);
    }
    onManagementActionHandled?.(managementAction.id);
  }, [managementAction, managing, user.companyId, user.id, onManagementActionHandled]);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      // Silent error handling for sign out
    }
  };

  return (
    <GlassScreen edges={embedded ? [] : undefined}><View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 22, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="menu-outline" label="Open menu" onPress={() => setShowMenuModal(true)} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: palette.secondary, fontSize: 11, letterSpacing: 1.2, fontWeight: '700' }}>ROUTE LOGISTICS</Text>
          <Text numberOfLines={1} style={{ color: palette.text, fontSize: 19, fontWeight: '700' }}>{user.companyName || user.businessName || 'My workspace'}</Text>
        </View>
        <IconButton icon="settings-outline" label="Open settings" onPress={() => navigation.navigate('settings')} />
      </View>
      <BoundedScrollView refreshControl={<RefreshControl refreshing={work.isFetching} onRefresh={loadJobs} tintColor={palette.accent} colors={[palette.accent]} />} contentContainerStyle={{ padding: 22, paddingTop: 12, gap: 18, paddingBottom: 30, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ gap: 6 }}><Text style={{ color: palette.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.6 }}>{t('welcome')}, {user.name?.split(' ')[0]}.</Text><Text style={{ color: palette.secondary, fontSize: 14, textTransform: 'capitalize' }}>{user.role || 'Independent business'} · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</Text></View>
        <GlassCard>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 5 }}><Text style={{ color: palette.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 }}>{permissions.isTechnician ? 'My Work' : 'Your schedule'}</Text><Text style={{ color: palette.text, fontSize: 23, fontWeight: '700' }}>{isLoadingJobs ? 'Loading…' : jobs.length + (jobs.length === 1 ? ' job' : ' jobs')}</Text></View>
            <GlassButton secondary title="View schedule" icon="calendar-outline" onPress={handleSchedulePress} />
          </View>
          {work.accessStatus === 'offline' && <Text accessibilityRole="text" style={{ color: palette.secondary, lineHeight: 21 }}>Offline · Showing saved assignments. Changes will sync after workspace access is verified.</Text>}
          {!!jobsError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{jobsError}</Text>}
          {!!customerRead.error && <Text accessibilityRole="alert" style={{ color: palette.danger }}>Customers could not refresh. {customerRead.error.message}</Text>}
          {!isLoadingJobs && !jobsError && !jobs.length && <Text style={{ color: palette.secondary, lineHeight: 22 }}>{permissions.isTechnician ? 'No jobs assigned for this period. Your manager assigns your work.' : 'No jobs scheduled for this period.'}</Text>}
          {jobs.slice(0, 4).map(job => <TouchableOpacity key={job.id} accessibilityRole="button" onPress={() => handleJobSelection(job)} style={{ borderTopWidth: 1, borderColor: palette.border, paddingTop: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: palette.input, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={job.status === 'completed' ? 'checkmark-outline' : 'briefcase-outline'} size={21} color={palette.accent} /></View>
            <View style={{ flex: 1, gap: 4 }}><Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{job.customerName || job.serviceType || 'Scheduled job'}</Text><Text style={{ color: palette.secondary, fontSize: 12 }}>{[job.time, job.serviceType, job.status, job.syncState ? `sync: ${job.syncState}` : ''].filter(Boolean).join(' · ')}</Text>{!!job.syncError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{job.syncError}</Text>}</View><Ionicons name="chevron-forward" size={17} color={palette.secondary} />
          </TouchableOpacity>)}
          {!embedded && <GlassButton secondary title="Refresh jobs" icon="refresh-outline" disabled={work.isFetching} onPress={loadJobs} />}
          {!!jobsError && <GlassButton secondary title="Check workspace access" icon="sync-outline" onPress={async () => { const result = await refreshUser(); if (result.success) loadJobs(); }} />}
        </GlassCard>
        {managing && <View style={{ gap: 10 }}><Text style={{ color: palette.text, fontSize: 18, fontWeight: '700' }}>Manage work</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><GlassButton title="Schedule service" icon="add-outline" onPress={handleScheduleServicePress} style={{ flexGrow: 1 }} /><GlassButton secondary title="Customers" icon="people-outline" onPress={() => setShowCustomerModal(true)} style={{ flexGrow: 1 }} /><GlassButton secondary title="Estimates" icon="document-text-outline" onPress={handleEstimatesPress} style={{ flexGrow: 1 }} /></View></View>}
        <OfflineStatus onSynced={loadJobs} />
      </BoundedScrollView>

      {/* Custom Menu Modal with Green Buttons */}
      <Modal
        visible={showMenuModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowMenuModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{t('miFactotum')}</Text>
            <Text style={styles.modalSubtitle}>Choose an option</Text>

            {managing && (
            <TouchableOpacity 
              style={styles.modalButton}
              onPress={() => {
                setShowMenuModal(false);
                setShowCustomerModal(true);
              }}
            >
                <Text style={styles.modalButtonText}>{t('customers')}</Text>
            </TouchableOpacity>
            )}

            <TouchableOpacity 
              style={styles.modalButton}
              onPress={() => {
                setShowMenuModal(false);
                handleSignOut();
              }}
            >
                <Text style={styles.modalButtonText}>{t('signOut')}</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.modalButton, styles.modalCancelButton]}
              onPress={() => setShowMenuModal(false)}
            >
              <Text style={[styles.modalButtonText, styles.modalCancelText]}>{t('cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Customer Management Modal */}
      <InlineJobPanel label="Customer management" priority={20}
        visible={showCustomerModal && managing}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Customers</Text>
              <TouchableOpacity 
                disabled={isSavingCustomer}
                onPress={() => { if (!customerSaving.current) setShowCustomerModal(false); }}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <BoundedScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.searchContainer}>
              <MaterialIcons name="search" size={20} color={COLORS.gray[500]} style={styles.searchIcon} />
              <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                style={styles.searchInput}
                placeholder="Search customers..."
                placeholderTextColor={COLORS.gray[500]}
              />
            </View>

            <View style={{ paddingHorizontal: SPACING.LARGE }}>
              {isLoadingCustomers ? (
                <View style={styles.emptyState}>
                  <MaterialIcons name="refresh" size={48} color={COLORS.primary[500]} />
                  <Text style={styles.emptyStateText}>Loading customers...</Text>
                </View>
              ) : customers.length === 0 ? (
                <View style={styles.emptyState}>
                  <MaterialIcons name="people" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>No customers yet</Text>
                  <Text style={styles.emptyStateSubtext}>Add your first customer below</Text>
                </View>
              ) : (
                customers.map((customer) => (
                  <View key={customer.id} style={styles.customerItem}>
                    <View style={styles.customerInfo}>
                      <Text style={styles.customerName}>{customer.name}</Text>
                      <Text style={styles.customerDetails}>{formatSavedAddress(customer)} • {customer.phone}</Text>
                    </View>
                    <View style={styles.customerActions}>
                      <TouchableOpacity accessibilityLabel={`Edit customer ${customer.name}`} disabled={isSavingCustomer} style={styles.actionIcon} onPress={() => startCustomerEdit(customer)}>
                        <MaterialIcons name="edit" size={20} color={COLORS.primary[500]} />
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={styles.actionIcon}
                        onPress={() => {
                          Alert.alert(
                            'Delete Customer',
                            `Are you sure you want to delete ${customer.name}?`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              { 
                                text: 'Delete', 
                                style: 'destructive',
                                onPress: async () => {
                                  await deleteCustomerFromFirebase(customer.id);
                                }
                              }
                            ]
                          );
                        }}
                      >
                        <MaterialIcons name="delete" size={20} color={COLORS.red[500]} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.customerForm}>
              <Text style={styles.formSectionTitle}>{editingCustomer ? 'Edit Customer' : 'Add New Customer'}</Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Name *</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={styles.textInput}
                  placeholder="Customer Name"
                  accessibilityLabel="Customer name" editable={!isSavingCustomer}
                  value={customerName}
                  onChangeText={setCustomerName}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Phone *</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={styles.textInput}
                  placeholder="(555) 123-4567"
                  accessibilityLabel="Customer phone" editable={!isSavingCustomer}
                  keyboardType="phone-pad"
                  value={customerPhone}
                  onChangeText={value => setCustomerPhone(formatPhone(value))}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Service address (optional for a new contact)</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={[styles.textInput, styles.textArea]}
                  placeholder="123 Main St, City, State 12345"
                  accessibilityLabel="Customer service address" editable={!isSavingCustomer}
                  multiline
                  numberOfLines={2}
                  value={customerAddress}
                  onChangeText={value => { setCustomerAddress(value); setCustomerValidation(null); setCustomerError(''); }}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Email (optional)</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={styles.textInput}
                  placeholder="customer@email.com"
                  accessibilityLabel="Customer email" editable={!isSavingCustomer}
                  keyboardType="email-address"
                  value={customerEmail}
                  onChangeText={setCustomerEmail}
                />
              </View>
              <AddressValidationNotice validation={customerValidation} disabled={isSavingCustomer} onUseSuggested={address => { setCustomerAddress(address); setCustomerValidation(null); setCustomerError(''); }} />
              {!!customerError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{customerError}</Text>}
              {editingCustomer && <GlassButton secondary title="Cancel customer edit" disabled={isSavingCustomer} onPress={resetCustomerForm} />}
            </View>

            <TouchableOpacity 
              style={[
                styles.addButton,
                (!isCustomerFormValid() || isSavingCustomer) && styles.disabledButton
              ]}
              accessibilityLabel={editingCustomer ? 'Save customer' : 'Add customer'}
              onPress={saveCustomer}
              disabled={!isCustomerFormValid() || isSavingCustomer}
            >
              <MaterialIcons name="add" size={24} color={COLORS.white} />
              <Text style={[
                styles.addButtonText,
                !isCustomerFormValid() && styles.disabledButtonText
              ]}>
                {isSavingCustomer ? 'Saving...' : editingCustomer ? 'Save Customer' : 'Add Customer'}
              </Text>
            </TouchableOpacity>
            </BoundedScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>
      </InlineJobPanel>

      {/* Schedule Service Modal */}
      <InlineJobPanel label="Schedule service" priority={20}
        visible={showScheduleServiceModal && managing}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowScheduleServiceModal(false)}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <View style={styles.bottomModalOverlay}>
            <View style={styles.bottomModalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{t('scheduleServiceTitle')}</Text>
                <TouchableOpacity 
                  disabled={isScheduling}
                  onPress={() => { if (!scheduleSaving.current) setShowScheduleServiceModal(false); }}
                  style={styles.closeButton}
                >
                  <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
                </TouchableOpacity>
              </View>

              <BoundedScrollView
                style={styles.scheduleForm}
                nestedScrollEnabled={true}
                keyboardShouldPersistTaps="handled"
              >
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{t('customer')} *</Text>
                <TouchableOpacity 
                  accessibilityLabel="Select service customer" disabled={isScheduling}
                  style={styles.customerSelector}
                  onPress={() => setShowCustomerDropdown(!showCustomerDropdown)}
                >
                  <Text style={[styles.customerSelectorText, selectedCustomer && styles.selectedText]}>
                    {selectedCustomer || t('selectCustomer')}
                  </Text>
                  <MaterialIcons 
                    name={showCustomerDropdown ? "arrow-drop-up" : "arrow-drop-down"} 
                    size={24} 
                    color={COLORS.gray[500]} 
                  />
                </TouchableOpacity>

                {showCustomerDropdown && (
                  <View style={styles.dropdown}>
                    {customers.length === 0 ? (
                      <View style={styles.dropdownItem}>
                        <Text style={styles.dropdownItemText}>{t('noCustomersAvailable')}</Text>
                      </View>
                    ) : (
                      customers.map((customer) => (
                        <TouchableOpacity
                          key={customer.id}
                          accessibilityLabel={`Select customer ${customer.name}`}
                          disabled={isScheduling}
                          style={styles.dropdownItem}
                          onPress={() => chooseCustomer(customer)}
                        >
                          <Text style={styles.dropdownItemText}>{customer.name}</Text>
                          <Text style={styles.dropdownItemSubtext}>{formatSavedAddress(customer)}</Text>
                        </TouchableOpacity>
                      ))
                    )}
                  </View>
                )}
              </View>

              <ServiceAddressEditor address={scheduleAddress} editing={scheduleAddressEditing} disabled={isScheduling}
                onEnable={() => { scheduleCustomerVersion.current = recordVersion(scheduleCustomer?.updatedAt); setScheduleAddressEditing(true); }}
                onChange={value => { setScheduleAddress(value); setScheduleAddressValidation(null); setScheduleError(''); }}
                validation={scheduleAddressValidation} onUseSuggested={value => { if (scheduleAddressEditing) { setScheduleAddress(value); setScheduleAddressValidation(null); setScheduleError(''); } }}
                canUpdateCustomer={schedulePermanentAvailable} permanent={saveScheduleCustomerAddress} onPermanent={setSaveScheduleCustomerAddress} />
              {!!scheduleError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{scheduleError}</Text>}

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{t('serviceType')} *</Text>
                <TouchableOpacity 
                  accessibilityLabel="Select service type"
                  style={styles.serviceSelector}
                  onPress={() => setShowServiceDropdown(!showServiceDropdown)}
                >
                  <Text style={[styles.serviceSelectorText, selectedService && styles.selectedText]}>
                    {selectedService || t('selectService')}
                  </Text>
                  <MaterialIcons 
                    name={showServiceDropdown ? "arrow-drop-up" : "arrow-drop-down"} 
                    size={24} 
                    color={COLORS.gray[500]} 
                  />
                </TouchableOpacity>

                {showServiceDropdown && (
                  <BoundedScrollView fillViewport={false}
                    style={styles.dropdown}
                    nestedScrollEnabled={true}
                    keyboardShouldPersistTaps="handled"
                  >
                    {!user?.services || user.services.length === 0 ? (
                      <View style={styles.dropdownItem}>
                        <Text style={styles.dropdownItemText}>{t('noServicesAvailable')}</Text>
                      </View>
                    ) : (
                      user.services.map((service, index) => (
                        <TouchableOpacity
                          key={index}
                          accessibilityLabel={`Select service ${service}`}
                          style={styles.dropdownItem}
                          onPress={() => {
                            setSelectedService(service);
                            setShowServiceDropdown(false);
                          }}
                        >
                          <Text style={styles.dropdownItemText}>{service}</Text>
                        </TouchableOpacity>
                      ))
                    )}
                  </BoundedScrollView>
                )}
              </View>

              <View style={styles.formRow}>
                <View style={styles.formGroupHalf}>
                  <Text style={styles.formLabel}>{t('date')} *</Text>
                  <TouchableOpacity accessibilityLabel="Service date" style={styles.dateSelector} onPress={openDatePicker}>
                    <MaterialIcons name="calendar-today" size={20} color={COLORS.primary[500]} />
                    <Text style={[styles.dateSelectorText, selectedDate && styles.selectedText]}>
                      {selectedDate || t('selectDate')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.formGroupHalf}>
                  <Text style={styles.formLabel}>{t('time')} *</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Service time" style={styles.timeSelector} onPress={openTimePicker}>
                    <MaterialIcons name="access-time" size={20} color={COLORS.primary[500]} />
                    <Text style={[styles.timeSelectorText, selectedTime && styles.selectedText]}>
                      {selectedTime ? timeLabel(selectedTime) : t('selectTime')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{t('expectedDuration')} *</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={styles.textInput}
                  placeholder="2"
                  keyboardType="numeric"
                  value={duration}
                  onChangeText={setDuration}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{t('estimatedCost')}</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={styles.textInput}
                  placeholder="$150"
                  keyboardType="numeric"
                  value={estimatedCost}
                  onChangeText={setEstimatedCost}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{t('notes')}</Text>
                <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                  style={[styles.textInput, styles.textArea]}
                  placeholder="Additional notes..."
                  multiline
                  numberOfLines={3}
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>
            </BoundedScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={[styles.modalButton, styles.cancelButton]}
                disabled={isScheduling}
                onPress={() => {
                  if (scheduleSaving.current) return;
                  resetScheduleForm();
                  setShowScheduleServiceModal(false);
                }}
              >
                <Text style={styles.cancelButtonText}>{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[
                  styles.modalButton, 
                  styles.confirmButton,
                  (!isScheduleFormValid() || isScheduling) && styles.disabledButton
                ]}
                accessibilityLabel="Save scheduled service"
                onPress={saveScheduledJob}
                disabled={!isScheduleFormValid() || isScheduling}
              >
                <Text style={[
                  styles.confirmButtonText,
                  !isScheduleFormValid() && styles.disabledButtonText
                ]}>
                  {isScheduling ? 'Saving...' : t('scheduleServiceButton')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
      </InlineJobPanel>

      {/* Schedule List Modal */}
      <InlineJobPanel label="Job list" priority={10}
        visible={showScheduleModal && !selectedJob}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowScheduleModal(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Schedule</Text>
              <TouchableOpacity accessibilityLabel="Close job list"
                onPress={() => setShowScheduleModal(false)}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            {!!jobsError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{jobsError}</Text>}
            <GlassButton secondary title="Refresh schedule" disabled={work.isFetching} onPress={loadJobs} />
            <View style={styles.filterContainer}>
              <TouchableOpacity 
                style={[styles.filterButton, activeFilter === 'day' && styles.activeFilterButton]}
                onPress={() => setActiveFilter('day')}
              >
                <Text style={[styles.filterButtonText, activeFilter === 'day' && styles.activeFilterButtonText]}>
                  {t('day')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.filterButton, activeFilter === 'week' && styles.activeFilterButton]}
                onPress={() => setActiveFilter('week')}
              >
                <Text style={[styles.filterButtonText, activeFilter === 'week' && styles.activeFilterButtonText]}>
                  {t('week')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.filterButton, activeFilter === 'month' && styles.activeFilterButton]}
                onPress={() => setActiveFilter('month')}
              >
                <Text style={[styles.filterButtonText, activeFilter === 'month' && styles.activeFilterButtonText]}>
                  {t('month')}
                </Text>
              </TouchableOpacity>
            </View>

            <BoundedScrollView style={styles.scheduleList}>
              {isLoadingJobs ? (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="schedule" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>Loading jobs...</Text>
                </View>
              ) : jobs.length === 0 ? (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="schedule" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>No jobs scheduled</Text>
                  <Text style={styles.emptyStateSubtext}>
                    {activeFilter === 'day' && 'No jobs scheduled for today'}
                    {activeFilter === 'week' && 'No jobs scheduled for this week'}
                    {activeFilter === 'month' && 'No jobs scheduled for this month'}
                  </Text>
                </View>
              ) : (
                jobs.map((job) => (
                  <TouchableOpacity 
                    key={job.id} 
                    style={styles.scheduleItem}
                    onPress={() => handleJobSelection(job)}
                  >
                    <View style={styles.scheduleTime}>
                      <Text style={styles.scheduleTimeText}>{job.time}</Text>
                    </View>
                    <View style={styles.scheduleDetails}>
                      <Text style={styles.scheduleTitle}>{job.serviceType} - {job.customerName}</Text>
                      <Text style={styles.scheduleLocation}>{job.date}</Text>
                      <Text style={styles.scheduleLocation}>{job.status}{job.syncState ? ` · sync: ${job.syncState}` : ''}</Text>
                      {!!job.syncError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{job.syncError}</Text>}
                      <Text style={styles.scheduleDuration}>
                        {job.duration} hours
                        {job.estimatedCost && ` • $${job.estimatedCost}`}
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.scheduleAction}>
                      <MaterialIcons name="more-vert" size={20} color={COLORS.gray[500]} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))
              )}
            </BoundedScrollView>
          </View>
        </View>
      </InlineJobPanel>

      {selectedJob && <InlineJobPanel visible={!showJobEditModal && selectedWork.canReadWork !== false && !selectedWork.resourceDenied} keepMounted label="Job details">
        <JobWorkflow key={selectedJob.id} job={selectedJob} onClose={closeJobWorkflow}
          onChanged={loadJobs} onInteractionChange={onJobInteraction}
          onEdit={managing ? () => handleJobEdit(selectedJob) : undefined}
          onFollowUp={managing ? scheduleFollowUp : undefined} />
      </InlineJobPanel>}
      {selectedJob && (selectedWork.canReadWork === false || selectedWork.resourceDenied) && <InlineJobPanel visible label="Work order access check" priority={12}>
        <View style={{ padding: 24, gap: 16 }}><Text accessibilityRole="header" style={{ color: palette.text, fontSize: 24, fontWeight: '700' }}>Work order</Text>
          <Text accessibilityRole={selectedWork.accessStatus === 'checking' ? 'text' : 'alert'} style={{ color: palette.text, lineHeight: 24 }}>{selectedWork.accessStatus === 'checking' ? 'Checking current work order access. Your draft is retained.' : selectedWork.error?.message || selectedWork.accessError || 'This work order could not be checked. Your draft is retained.'}</Text>
          <GlassButton title="Retry work order" onPress={() => selectedWork.refetch()} />
          <GlassButton secondary title="Return to jobs" onPress={() => { if (jobInteractionRef.current.hasDraft || jobInteractionRef.current.busy) Alert.alert('Draft retained', 'Save or explicitly discard the draft before leaving this work order.'); else closeJobWorkflow(); }} />
        </View>
      </InlineJobPanel>}

      {/* Date Picker Modal for iOS */}
      {Platform.OS === 'ios' && showDatePicker && (
        <InlineJobPanel label="Choose service date" priority={30}
          visible={showDatePicker}
          transparent={true}
          animationType="slide"
          onRequestClose={closeDatePicker}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerHeader}>
                <TouchableOpacity onPress={closeDatePicker}>
                  <Text style={styles.pickerDoneButton}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker themeVariant={isDark ? 'dark' : 'light'}
                value={selectedDateTime}
                mode="date"
                display="spinner"
                onChange={handleDateChange}
                minimumDate={new Date()}
                style={styles.iosDatePicker}
              />
            </View>
          </View>
        </InlineJobPanel>
      )}

      {/* Date Picker for Android */}
      {Platform.OS === 'android' && showDatePicker && (
        <DateTimePicker themeVariant={isDark ? 'dark' : 'light'}
          value={selectedDateTime}
          mode="date"
          display="default"
          onChange={handleDateChange}
          minimumDate={new Date()}
        />
      )}

      {/* One ordinary-view time chooser on both platforms; never a native Modal. */}
      {showTimePicker && (
        <InlineJobPanel label="Choose service time" priority={30} visible>
          <View style={styles.pickerModalOverlay}>
            <View style={[styles.pickerModalContent, { maxHeight: '90%' }]}>
              <BoundedScrollView fillViewport={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22 }}>
                <QuarterHourPicker value={showJobEditModal ? editJobData.time : selectedTime} disabled={isEditingJob} onChange={handleTimeChange} onCancel={closeTimePicker} />
              </BoundedScrollView>
            </View>
          </View>
        </InlineJobPanel>
      )}

      {/* Job Edit Modal */}
      <InlineJobPanel label="Edit job" priority={20}
        visible={showJobEditModal && managing}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowJobEditModal(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Job</Text>
              <TouchableOpacity 
                disabled={isEditingJob}
                onPress={() => { if (!jobSaving.current) { jobMutation.current++; setShowJobEditModal(false); } }}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <KeyboardAvoidingView 
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={styles.editForm}
            >
              <BoundedScrollView style={styles.editFormContent}>
                <ServiceAddressEditor address={editJobData.address || ''} editing={jobAddressEditing} disabled={isEditingJob}
                  onEnable={() => { jobEditBase.current.customerVersion = recordVersion(editCustomer?.updatedAt); setJobAddressEditing(true); }}
                  onChange={address => { setEditJobData(previous => ({ ...previous, address })); setJobAddressValidation(null); setJobEditError(''); }}
                  validation={jobAddressValidation} onUseSuggested={address => { if (jobAddressEditing) { setEditJobData(previous => ({ ...previous, address })); setJobAddressValidation(null); setJobEditError(''); } }}
                  canUpdateCustomer={editPermanentAvailable} permanent={saveJobCustomerAddress} onPermanent={setSaveJobCustomerAddress} />
                {!!jobEditError && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{jobEditError}</Text>}
                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Customer Name *</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={styles.textInput}
                    placeholder="Enter customer name"
                    value={editJobData.customerName}
                    onChangeText={(text) => setEditJobData({...editJobData, customerName: text})}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Service Type *</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={styles.textInput}
                    placeholder="Enter service type"
                    value={editJobData.serviceType}
                    onChangeText={(text) => setEditJobData({...editJobData, serviceType: text})}
                  />
                </View>

                <View style={styles.formRow}>
                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Date *</Text>
                    <TouchableOpacity 
                      style={styles.dateTimeButton}
                      onPress={openDatePicker}
                    >
                      <Text style={styles.dateTimeButtonText}>
                        {editJobData.date || 'Select Date'}
                      </Text>
                      <MaterialIcons name="calendar-today" size={20} color={COLORS.primary[500]} />
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Time *</Text>
                    <TouchableOpacity 
                      accessibilityRole="button"
                      accessibilityLabel="Edit job time"
                      style={styles.dateTimeButton}
                      onPress={openTimePicker}
                    >
                      <Text style={styles.dateTimeButtonText}>
                        {editJobData.time ? timeLabel(editJobData.time) : 'Select Time'}
                      </Text>
                      <MaterialIcons name="access-time" size={20} color={COLORS.primary[500]} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.formRow}>
                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Duration (hours)</Text>
                    <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                      style={styles.textInput}
                      placeholder="2.5"
                      keyboardType="numeric"
                      value={editJobData.duration}
                      onChangeText={(text) => setEditJobData({...editJobData, duration: text})}
                    />
                  </View>

                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Estimated Cost</Text>
                    <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                      style={styles.textInput}
                      placeholder="150.00"
                      keyboardType="numeric"
                      value={editJobData.estimatedCost}
                      onChangeText={(text) => setEditJobData({...editJobData, estimatedCost: text})}
                    />
                  </View>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Status</Text>
                  <View style={styles.statusSelector}>
                    <TouchableOpacity 
                      style={[
                        styles.statusOption, 
                        editJobData.status === 'scheduled' && styles.statusOptionSelected
                      ]}
                      onPress={() => setEditJobData({...editJobData, status: 'scheduled'})}
                    >
                      <Text style={[
                        styles.statusOptionText,
                        editJobData.status === 'scheduled' && styles.statusOptionTextSelected
                      ]}>Scheduled</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={[
                        styles.statusOption, 
                        editJobData.status === 'in-progress' && styles.statusOptionSelected
                      ]}
                      onPress={() => setEditJobData({...editJobData, status: 'in-progress'})}
                    >
                      <Text style={[
                        styles.statusOptionText,
                        editJobData.status === 'in-progress' && styles.statusOptionTextSelected
                      ]}>In Progress</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={[
                        styles.statusOption, 
                        editJobData.status === 'completed' && styles.statusOptionSelected
                      ]}
                      onPress={() => setEditJobData({...editJobData, status: 'completed'})}
                    >
                      <Text style={[
                        styles.statusOptionText,
                        editJobData.status === 'completed' && styles.statusOptionTextSelected
                      ]}>Completed</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Notes</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={[styles.textInput, styles.textArea]}
                    placeholder="Additional notes..."
                    multiline
                    numberOfLines={3}
                    value={editJobData.notes}
                    onChangeText={(text) => setEditJobData({...editJobData, notes: text})}
                  />
                </View>

              </BoundedScrollView>
            </KeyboardAvoidingView>

            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={[styles.modalButton, styles.cancelButton]}
                disabled={isEditingJob}
                onPress={() => { if (!jobSaving.current) { jobMutation.current++; setShowJobEditModal(false); } }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[
                  styles.modalButton, 
                  styles.confirmButton,
                  (!editJobData.customerName || !editJobData.serviceType || !editJobData.date || !editJobData.time) && styles.disabledButton
                ]}
                accessibilityLabel="Save job changes" onPress={saveEditedJob}
                disabled={!editJobData.customerName || !editJobData.serviceType || !editJobData.date || !editJobData.time || isEditingJob}
              >
                <Text style={[
                  styles.confirmButtonText,
                  (!editJobData.customerName || !editJobData.serviceType || !editJobData.date || !editJobData.time) && styles.disabledButtonText
                ]}>
                  {isEditingJob ? 'Saving...' : 'Save Changes'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </InlineJobPanel>

      {/* Estimates List Modal */}
      <Modal
        visible={showEstimatesModal && managing}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowEstimatesModal(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Estimates</Text>
              <TouchableOpacity 
                onPress={() => setShowEstimatesModal(false)}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.estimatesActions}>
              <TouchableOpacity 
                style={styles.createEstimateButton}
                onPress={() => setShowCreateEstimateModal(true)}
              >
                <MaterialIcons name="add" size={20} color={COLORS.white} />
                <Text style={styles.createEstimateButtonText}>Create Estimate</Text>
              </TouchableOpacity>
            </View>

            <BoundedScrollView style={styles.estimatesList}>
              {isLoadingEstimates ? (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="description" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>Loading estimates...</Text>
                </View>
              ) : estimates.length === 0 ? (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="description" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>No estimates yet</Text>
                  <Text style={styles.emptyStateSubtext}>Create your first estimate to get started</Text>
                </View>
              ) : (
                estimates.map((estimate) => (
                  <View key={estimate.id} style={styles.estimateItem}>
                    <View style={styles.estimateHeader}>
                      <Text style={styles.estimateCustomer}>{estimate.customerName}</Text>
                      <View style={[styles.statusBadge, styles[`status${estimate.status.charAt(0).toUpperCase() + estimate.status.slice(1)}`]]}>
                        <Text style={styles.statusText}>{estimate.status}</Text>
                      </View>
                    </View>
                    <Text style={styles.estimateService}>{estimate.serviceType}</Text>
                    <Text style={styles.estimateNumber}>#{estimate.estimateNumber}</Text>
                    <Text style={styles.estimateCost}>${estimate.totalCost}</Text>
                    <Text style={styles.estimateDate}>
                      Created: {new Date(estimate.createdAt).toLocaleDateString()}
                    </Text>
                    {estimate.validUntil && (
                      <Text style={styles.estimateValidUntil}>
                        Valid until: {new Date(estimate.validUntil).toLocaleDateString()}
                      </Text>
                    )}

                    <View style={styles.estimateActions}>
                      <TouchableOpacity 
                        style={[styles.estimateActionButton, styles.secondaryButton]}
                        onPress={() => generatePDF(estimate)}
                      >
                        <Text style={styles.secondaryButtonText}>Generate PDF</Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={styles.estimateActionButton}
                        onPress={() => convertEstimateToJob(estimate)}
                      >
                        <Text style={styles.estimateActionText}>Convert to Job</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </BoundedScrollView>
          </View>
        </View>
      </Modal>

      {/* Create Estimate Modal */}
      <Modal
        visible={showCreateEstimateModal && managing}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowCreateEstimateModal(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Estimate</Text>
              <View style={styles.modalHeaderActions}>
                <TouchableOpacity 
                  style={styles.clearButton}
                  onPress={() => {
                    setEstimateData({
                      customerName: '',
                      serviceType: '',
                      scopeOfWork: '',
                      materials: '',
                      laborHours: '',
                      laborRate: '',
                      materialCost: '',
                      totalCost: '',
                      notes: ''
                    });
                  }}
                >
                  <MaterialIcons name="refresh" size={20} color={COLORS.primary[500]} />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.templateButton}
                  onPress={() => setShowTemplateModal(true)}
                >
                  <MaterialIcons name="content-copy" size={20} color={COLORS.primary[500]} />
                  <Text style={styles.templateButtonText}>Template</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={() => setShowCreateEstimateModal(false)}
                  style={styles.closeButton}
                >
                  <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
                </TouchableOpacity>
              </View>
            </View>

            <KeyboardAvoidingView 
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={styles.estimateForm}
            >
              <BoundedScrollView style={styles.estimateFormContent}>
                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Customer *</Text>
                  <TouchableOpacity 
                    style={styles.customerSelector}
                    onPress={() => setShowCustomerDropdown(true)}
                  >
                    <Text style={styles.customerSelectorText}>
                      {estimateData.customerName || 'Select Customer'}
                    </Text>
                    <MaterialIcons name="arrow-drop-down" size={24} color={COLORS.text.secondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Service Type *</Text>
                  <TouchableOpacity 
                    style={styles.serviceSelector}
                    onPress={() => setShowServiceDropdown(true)}
                  >
                    <Text style={styles.serviceSelectorText}>
                      {estimateData.serviceType || 'Select Service Type'}
                    </Text>
                    <MaterialIcons name="arrow-drop-down" size={24} color={COLORS.text.secondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Scope of Work *</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={[styles.textInput, styles.textArea]}
                    placeholder="Describe the work to be performed..."
                    multiline
                    numberOfLines={4}
                    value={estimateData.scopeOfWork}
                    onChangeText={(text) => setEstimateData({...estimateData, scopeOfWork: text})}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Materials</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={[styles.textInput, styles.textArea]}
                    placeholder="List materials needed..."
                    multiline
                    numberOfLines={3}
                    value={estimateData.materials}
                    onChangeText={(text) => setEstimateData({...estimateData, materials: text})}
                  />
                </View>

                <View style={styles.formRow}>
                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Labor Hours</Text>
                    <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                      style={styles.textInput}
                      placeholder="2.5"
                      keyboardType="numeric"
                      value={estimateData.laborHours}
                      onChangeText={(text) => setEstimateData({...estimateData, laborHours: text})}
                    />
                  </View>

                  <View style={[styles.formGroup, styles.halfWidth]}>
                    <Text style={styles.formLabel}>Labor Rate ($/hr)</Text>
                    <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                      style={styles.textInput}
                      placeholder="75.00"
                      keyboardType="numeric"
                      value={estimateData.laborRate}
                      onChangeText={(text) => setEstimateData({...estimateData, laborRate: text})}
                    />
                  </View>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Material Cost</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={styles.textInput}
                    placeholder="150.00"
                    keyboardType="numeric"
                    value={estimateData.materialCost}
                    onChangeText={(text) => setEstimateData({...estimateData, materialCost: text})}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Total Cost</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={styles.textInput}
                    placeholder="300.00"
                    keyboardType="numeric"
                    value={estimateData.totalCost}
                    onChangeText={(text) => setEstimateData({...estimateData, totalCost: text})}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Notes</Text>
                  <TextInput keyboardAppearance={isDark ? 'dark' : 'light'}
                    style={[styles.textInput, styles.textArea]}
                    placeholder="Additional notes..."
                    multiline
                    numberOfLines={3}
                    value={estimateData.notes}
                    onChangeText={(text) => setEstimateData({...estimateData, notes: text})}
                  />
                </View>
              </BoundedScrollView>
            </KeyboardAvoidingView>

            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setShowCreateEstimateModal(false)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[
                  styles.modalButton, 
                  styles.confirmButton,
                  (!estimateData.customerName || !estimateData.serviceType || !estimateData.scopeOfWork) && styles.disabledButton
                ]}
                onPress={createEstimate}
                disabled={!estimateData.customerName || !estimateData.serviceType || !estimateData.scopeOfWork}
              >
                <Text style={[
                  styles.confirmButtonText,
                  (!estimateData.customerName || !estimateData.serviceType || !estimateData.scopeOfWork) && styles.disabledButtonText
                ]}>
                  Create Estimate
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Template Selection Modal */}
      <Modal
        visible={showTemplateModal && managing}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowTemplateModal(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose Template</Text>
              <TouchableOpacity 
                onPress={() => setShowTemplateModal(false)}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <BoundedScrollView style={styles.templateList}>
              <Text style={styles.templateTitle}>Choose a Template:</Text>
              <Text style={styles.templateDescription}>Select a template to auto-fill the estimate form</Text>

              <TouchableOpacity 
                style={styles.templateItem}
                onPress={() => {
                  applyTemplate('Pool Maintenance');
                  setShowTemplateModal(false);
                }}
              >
                <View style={styles.templateHeader}>
                  <Text style={styles.templateTitle}>Pool Maintenance</Text>
                  <Text style={styles.templatePrice}>$175</Text>
                </View>
                <Text style={styles.templateDescription}>Weekly pool maintenance including water testing, cleaning, and equipment inspection</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.templateItem}
                onPress={() => {
                  applyTemplate('Pest Control');
                  setShowTemplateModal(false);
                }}
              >
                <View style={styles.templateHeader}>
                  <Text style={styles.templateTitle}>Pest Control Treatment</Text>
                  <Text style={styles.templatePrice}>$172.50</Text>
                </View>
                <Text style={styles.templateDescription}>Comprehensive pest control treatment with inspection and preventive barrier treatment</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.templateItem}
                onPress={() => {
                  applyTemplate('General Handyman');
                  setShowTemplateModal(false);
                }}
              >
                <View style={styles.templateHeader}>
                  <Text style={styles.templateTitle}>General Handyman</Text>
                  <Text style={styles.templatePrice}>$245</Text>
                </View>
                <Text style={styles.templateDescription}>Various repair and maintenance tasks including plumbing, electrical, and painting</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.templateItem}
                onPress={() => {
                  applyTemplate('HVAC Service');
                  setShowTemplateModal(false);
                }}
              >
                <View style={styles.templateHeader}>
                  <Text style={styles.templateTitle}>HVAC Maintenance</Text>
                  <Text style={styles.templatePrice}>$300</Text>
                </View>
                <Text style={styles.templateDescription}>HVAC system maintenance including filter replacement, cleaning, and performance testing</Text>
              </TouchableOpacity>
            </BoundedScrollView>
          </View>
        </View>
      </Modal>

      {/* Customer Selection Modal */}
      <Modal
        visible={showCustomerDropdown && showCreateEstimateModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowCustomerDropdown(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Customer</Text>
              <TouchableOpacity 
                onPress={() => setShowCustomerDropdown(false)}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <BoundedScrollView style={styles.customerList}>
              {customers.length === 0 ? (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="person" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>No customers yet</Text>
                  <Text style={styles.emptyStateSubtext}>Add your first customer to get started</Text>
                </View>
              ) : (
                customers.map((customer) => (
                  <TouchableOpacity
                    key={customer.id}
                    style={styles.customerItem}
                    onPress={() => {
                      setEstimateData({...estimateData, customerName: customer.name});
                      setShowCustomerDropdown(false);
                    }}
                  >
                    <View style={styles.customerInfo}>
                      <Text style={styles.customerName}>{customer.name}</Text>
                      <Text style={styles.customerDetails}>
                        {customer.phone} • {formatSavedAddress(customer)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}

              <TouchableOpacity 
                style={styles.addButton}
                onPress={() => {
                  setShowCustomerDropdown(false);
                  // TODO: Open add customer modal or navigate to customer management
                  Alert.alert('Add Customer', 'Add customer functionality will be implemented');
                }}
              >
                <MaterialIcons name="add" size={20} color={COLORS.white} />
                <Text style={styles.addButtonText}>Add New Customer</Text>
              </TouchableOpacity>
            </BoundedScrollView>
          </View>
        </View>
      </Modal>

      {/* Service Type Selection Modal */}
      <Modal
        visible={showServiceDropdown && showCreateEstimateModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowServiceDropdown(false)}
      >
        <View style={styles.bottomModalOverlay}>
          <View style={styles.bottomModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Service Type</Text>
              <TouchableOpacity 
                onPress={() => setShowServiceDropdown(false)}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color={COLORS.text.primary} />
              </TouchableOpacity>
            </View>

            <BoundedScrollView style={styles.customerList}>
              {user?.services && user.services.length > 0 ? (
                user.services.map((service, index) => (
                  <TouchableOpacity
                    key={index}
                    style={styles.customerItem}
                    onPress={() => {
                      setEstimateData({...estimateData, serviceType: service});
                      setShowServiceDropdown(false);
                    }}
                  >
                    <View style={styles.customerInfo}>
                      <Text style={styles.customerName}>{service}</Text>
                    </View>
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.emptyStateContainer}>
                  <MaterialIcons name="build" size={48} color={COLORS.gray[400]} />
                  <Text style={styles.emptyStateText}>No services configured</Text>
                  <Text style={styles.emptyStateSubtext}>Update your services in Settings</Text>
                </View>
              )}
            </BoundedScrollView>
          </View>
        </View>
      </Modal>
    </View></GlassScreen>
  );
};

const createStyles = (COLORS) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background.secondary,
  },
  headerContainer: {
    backgroundColor: COLORS.primary[500],
    position: 'relative',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: hp('6%'),
    paddingBottom: SPACING.LARGE,
    paddingHorizontal: SPACING.LARGE,
  },
  menuButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: BORDER_RADIUS.full,
    padding: SPACING.SMALL,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: BORDER_RADIUS.full,
    padding: SPACING.SMALL,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: {
    flex: 1,
  },
  scrollContent: {
    flex: 1,
  },
  logoText: {
    fontSize: Platform.OS === 'ios' ? FONT_SIZES.DISPLAY * 0.7 : FONT_SIZES.DISPLAY * 0.8,
    fontWeight: 'bold',
    marginBottom: SPACING.SMALL,
  },
  factotumText: {
    color: COLORS.white,
  },
  welcomeText: {
    fontSize: Platform.OS === 'ios' ? FONT_SIZES.HEADING * 0.8 : FONT_SIZES.HEADING,
    color: COLORS.text.secondary,
  },
  servicesContainer: {
    padding: SPACING.LARGE,
  },
  sectionTitle: {
    fontSize: Platform.OS === 'ios' ? FONT_SIZES.LARGE * 0.6 : FONT_SIZES.LARGE * 0.8, // 40% reduction on iOS, 20% on Android
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: SPACING.MEDIUM,
  },
  serviceCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.background.secondary,
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    marginBottom: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[200],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  servicesList: {
    // No special styling needed for vertical list
  },
  noServicesContainer: {
    alignItems: 'center',
    padding: SPACING.LARGE,
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    marginBottom: SPACING.MEDIUM,
  },
  noServicesText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
    marginTop: SPACING.SMALL,
    textAlign: 'center',
  },
  noServicesSubtext: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.tertiary,
    marginTop: SPACING.xs,
    textAlign: 'center',
  },
  serviceIconContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.gray[50],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.MEDIUM,
  },
  serviceContent: {
    flex: 1,
    justifyContent: 'center',
  },
  serviceTitle: {
    fontSize: Platform.OS === 'ios' ? FONT_SIZES.HEADING * 0.6 : FONT_SIZES.HEADING * 0.8, // 40% reduction on iOS, 20% on Android
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: SPACING.TINY,
  },
  serviceDescription: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.tertiary,
  },
  actionsContainer: {
    backgroundColor: COLORS.background.secondary,
    padding: SPACING.LARGE,
    borderTopWidth: 1,
    borderTopColor: COLORS.gray[200],
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
  },
  actionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  actionButton: {
    width: '48%',
    backgroundColor: COLORS.primary[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    alignItems: 'center',
    marginBottom: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.primary[200],
  },
  actionButtonText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.primary[700],
    marginTop: SPACING.TINY,
    textAlign: 'center',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: COLORS.background.secondary,
    borderRadius: BORDER_RADIUS.LARGE,
    padding: SPACING.LARGE,
    width: wp('80%'),
    maxWidth: 300,
  },
  modalTitle: {
    fontSize: FONT_SIZES.HEADING,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginBottom: SPACING.SMALL,
  },
  modalSubtitle: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: SPACING.LARGE,
  },
  modalButton: {
    backgroundColor: COLORS.primary[500],
    paddingVertical: SPACING.SMALL,
    paddingHorizontal: SPACING.SMALL,
    borderRadius: BORDER_RADIUS.MEDIUM,
    marginBottom: SPACING.SMALL,
  },
  modalButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    textAlign: 'center',
  },
  modalCancelButton: {
    backgroundColor: COLORS.gray[100],
  },
  modalCancelText: {
    color: COLORS.text.secondary,
  },
  // Bottom Modal Styles
  bottomModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  bottomModalContent: {
    backgroundColor: COLORS.background.secondary,
    borderTopLeftRadius: BORDER_RADIUS.LARGE,
    borderTopRightRadius: BORDER_RADIUS.LARGE,
    height: '90%',
    paddingBottom: SPACING.LARGE,
  },
  templateModalContent: {
    backgroundColor: COLORS.background.secondary,
    borderTopLeftRadius: BORDER_RADIUS.LARGE,
    borderTopRightRadius: BORDER_RADIUS.LARGE,
    maxHeight: '85%',
    paddingBottom: SPACING.LARGE,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: SPACING.LARGE,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[200],
  },
  closeButton: {
    padding: SPACING.SMALL,
  },
  // Customer Modal Styles
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    margin: SPACING.LARGE,
    marginBottom: SPACING.MEDIUM,
    paddingHorizontal: SPACING.MEDIUM,
  },
  searchIcon: {
    marginRight: SPACING.SMALL,
  },
  searchInput: {
    flex: 1,
    paddingVertical: SPACING.MEDIUM,
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.primary,
  },
  customerList: {
    maxHeight: '40%',
    paddingHorizontal: SPACING.LARGE,
  },
  customerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.MEDIUM,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[100],
  },
  customerInfo: {
    flex: 1,
  },
  customerName: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: SPACING.TINY,
  },
  customerDetails: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
  },
  customerActions: {
    flexDirection: 'row',
    gap: SPACING.SMALL,
  },
  actionIcon: {
    padding: SPACING.SMALL,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary[500],
    margin: SPACING.LARGE,
    paddingVertical: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
    gap: SPACING.SMALL,
  },
  addButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
  },
  customerForm: {
    padding: SPACING.LARGE,
    borderTopWidth: 1,
    borderTopColor: COLORS.gray[200],
  },
  formSectionTitle: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: SPACING.MEDIUM,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: SPACING.XLARGE,
  },


  // Schedule Service Modal Styles
  scheduleForm: {
    padding: SPACING.LARGE,
    flex: 1,
  },
  formGroup: {
    marginBottom: SPACING.SMALL,
  },

  formGroupHalf: {
    flex: 1,
  },
  formLabel: {
    fontSize: FONT_SIZES.CAPTION,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: SPACING.TINY,
  },



  customerSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
  },
  customerSelectorText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
  },
  serviceSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
  },
  serviceSelectorText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
  },
  dateSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
    gap: SPACING.SMALL,
  },
  dateSelectorText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
  },
  timeSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
    gap: SPACING.SMALL,
  },
  timeSelectorText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
  },
  textInput: {
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.primary,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    padding: SPACING.LARGE,
    gap: SPACING.MEDIUM,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: COLORS.red[400],
    // backgroundColor: COLORS.gray[100],
    paddingVertical: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
  },
  cancelButtonText: {
    color: COLORS.text.secondary,
    fontSize: FONT_SIZES.BODY,
    fontWeight: '600',
    textAlign: 'center',
  },
  confirmButton: {
    flex: 1,
    backgroundColor: COLORS.primary[500],
    paddingVertical: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
  },
  confirmButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.BODY,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Schedule List Modal Styles
  filterContainer: {
    flexDirection: 'row',
    padding: SPACING.LARGE,
    gap: SPACING.SMALL,
  },
  filterButton: {
    flex: 1,
    backgroundColor: COLORS.gray[100],
    paddingVertical: SPACING.SMALL,
    borderRadius: BORDER_RADIUS.MEDIUM,
    alignItems: 'center',
  },
  filterButtonText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  scheduleList: {
    paddingHorizontal: SPACING.LARGE,
    maxHeight: '50%',
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.MEDIUM,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[100],
  },
  scheduleTime: {
    width: 60,
    alignItems: 'center',
  },
  scheduleTimeText: {
    fontSize: FONT_SIZES.CAPTION,
    fontWeight: '600',
    color: COLORS.primary[500],
  },
  scheduleDetails: {
    flex: 1,
    marginLeft: SPACING.MEDIUM,
  },
  scheduleTitle: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: SPACING.TINY,
  },
  scheduleLocation: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginBottom: SPACING.TINY,
  },
  scheduleDuration: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.primary[500],
    fontWeight: '500',
  },
  scheduleAction: {
    padding: SPACING.SMALL,
  },
  // Form Validation Styles
  selectedText: {
    color: COLORS.text.primary,
    fontWeight: '500',
  },
  disabledButton: {
    backgroundColor: COLORS.gray[300],
    opacity: 0.6,
  },
  disabledButtonText: {
    color: COLORS.gray[500],
  },
  // Dropdown Styles
  dropdown: {
    backgroundColor: COLORS.background.secondary,
    borderRadius: BORDER_RADIUS.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
    marginTop: SPACING.SMALL,
    maxHeight: 150,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  dropdownItem: {
    padding: SPACING.MEDIUM,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[100],
  },
  dropdownItemText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.primary,
    fontWeight: '500',
  },
  dropdownItemSubtext: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginTop: SPACING.TINY,
  },
  // Active Filter Styles
  activeFilterButton: {
    backgroundColor: COLORS.primary[500],
  },
  activeFilterButtonText: {
    color: COLORS.white,
    fontWeight: '600',
  },
  // Empty State Styles
  emptyStateContainer: {
    alignItems: 'center',
    padding: SPACING.XLARGE,
    marginTop: SPACING.LARGE,
  },
  emptyStateText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
    marginTop: SPACING.MEDIUM,
    textAlign: 'center',
  },
  emptyStateSubtext: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.tertiary,
    marginTop: SPACING.SMALL,
    textAlign: 'center',
  },
  // Job Details Styles
  jobDetailsContent: {
    padding: SPACING.LARGE,
  },
  jobDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: SPACING.SMALL,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[100],
  },
  jobDetailLabel: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
    fontWeight: '500',
    flex: 1,
  },
  jobDetailValue: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.primary,
    fontWeight: '600',
    flex: 2,
    textAlign: 'right',
  },

  // Job Action Button Styles
  editButton: {
    flex: 1,
    backgroundColor: COLORS.accent.blue,
    paddingVertical: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,


    // backgroundColor: COLORS.accent.blue,
    // flex: 1,
    // marginHorizontal: SPACING.SMALL,
  },
  editButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.BODY,
    fontWeight: '600',
    textAlign: 'center',
  },
  followUpButton: {
    backgroundColor: COLORS.accent.green,
    flex: 1,
    marginHorizontal: SPACING.SMALL,
  },
  followUpButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Job Completion Form Styles
  completionForm: {
    padding: SPACING.LARGE,
    maxHeight: hp('60%'),
  },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.gray[50],
    borderRadius: BORDER_RADIUS.MEDIUM,
    padding: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[300],
    borderStyle: 'dashed',
  },
  photoButtonText: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.primary[500],
    marginLeft: SPACING.SMALL,
    fontWeight: '500',
  },
  photoCountText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginTop: SPACING.SMALL,
    textAlign: 'center',
  },
  // iOS Picker Modal Styles
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  pickerModalContent: {
    backgroundColor: COLORS.background.secondary,
    borderTopLeftRadius: BORDER_RADIUS.LARGE,
    borderTopRightRadius: BORDER_RADIUS.LARGE,
    paddingBottom: SPACING.LARGE,
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: SPACING.MEDIUM,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[200],
  },
  pickerDoneButton: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.primary[500],
    fontWeight: '600',
  },
  iosDatePicker: {
    height: 200,
  },
  // Confirmation Modal Styles
  confirmModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.LARGE,
  },
  confirmModalContent: {
    backgroundColor: COLORS.background.secondary,
    borderRadius: BORDER_RADIUS.LARGE,
    padding: SPACING.XLARGE,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
  },
  confirmModalTitle: {
    fontSize: FONT_SIZES.LARGE,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginTop: SPACING.MEDIUM,
    marginBottom: SPACING.SMALL,
    textAlign: 'center',
  },
  confirmModalMessage: {
    fontSize: FONT_SIZES.MEDIUM,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: SPACING.LARGE,
    lineHeight: 22,
  },
  confirmModalActions: {
    flexDirection: 'row',
    gap: SPACING.MEDIUM,
    width: '100%',
  },
  confirmModalButton: {
    flex: 1,
    paddingVertical: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
    alignItems: 'center',
  },
  confirmModalCancelButton: {
    backgroundColor: COLORS.gray[100],
  },
  confirmModalCancelText: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.secondary,
  },
  confirmModalConfirmButton: {
    backgroundColor: COLORS.primary[500],
  },
  confirmModalConfirmText: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.white,
  },

  // Job Edit Modal Styles
  editForm: {
    flex: 1,
  },
  editFormContent: {
    flex: 1,
    paddingHorizontal: SPACING.LARGE,
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.MEDIUM,
  },
  halfWidth: {
    flex: 1,
    marginHorizontal: SPACING.SMALL,
  },
  statusSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.SMALL,
  },
  statusOption: {
    flex: 1,
    paddingVertical: SPACING.SMALL,
    paddingHorizontal: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.SMALL,
    backgroundColor: COLORS.gray[100],
    marginHorizontal: SPACING.TINY,
    alignItems: 'center',
  },
  statusOptionSelected: {
    backgroundColor: COLORS.primary[500],
  },
  statusOptionText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  statusOptionTextSelected: {
    color: COLORS.white,
    fontWeight: '600',
  },
  photoList: {
    marginTop: SPACING.SMALL,
  },
  photoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.gray[50],
    paddingVertical: SPACING.SMALL,
    paddingHorizontal: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.SMALL,
    marginBottom: SPACING.SMALL,
  },
  photoItemText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.primary,
  },
  removePhotoButton: {
    padding: SPACING.TINY,
  },

  // Estimates Modal Styles
  estimatesActions: {
    paddingHorizontal: SPACING.LARGE,
    paddingVertical: SPACING.MEDIUM,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[200],
  },
  createEstimateButton: {
    backgroundColor: COLORS.primary[500],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.MEDIUM,
    paddingHorizontal: SPACING.LARGE,
    borderRadius: BORDER_RADIUS.MEDIUM,
  },
  createEstimateButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    marginLeft: SPACING.SMALL,
  },
  estimatesList: {
    flex: 1,
    paddingHorizontal: SPACING.LARGE,
  },
  estimateItem: {
    backgroundColor: COLORS.gray[50],
    padding: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
    marginBottom: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[200],
  },
  estimateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.SMALL,
  },
  estimateCustomer: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.primary,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.TINY,
    borderRadius: BORDER_RADIUS.SMALL,
  },
  statusDraft: {
    backgroundColor: COLORS.gray[200],
  },
  statusSent: {
    backgroundColor: COLORS.blue[200],
  },
  statusAccepted: {
    backgroundColor: COLORS.green[200],
  },
  statusDeclined: {
    backgroundColor: COLORS.red[200],
  },
  statusText: {
    fontSize: FONT_SIZES.SMALL,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  estimateService: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginBottom: SPACING.TINY,
  },
  estimateCost: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.primary[500],
    marginBottom: SPACING.TINY,
  },
  estimateNumber: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.primary[500],
    fontWeight: '600',
    marginBottom: SPACING.TINY,
  },
  estimateDate: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginBottom: SPACING.TINY,
  },
  estimateValidUntil: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginBottom: SPACING.SMALL,
  },
  estimateActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  estimateActionButton: {
    backgroundColor: COLORS.primary[500],
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
    borderRadius: BORDER_RADIUS.SMALL,
    flex: 1,
    marginHorizontal: SPACING.TINY,
  },
  estimateActionText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.SMALL,
    fontWeight: '600',
    textAlign: 'center',
  },
  secondaryButton: {
    backgroundColor: COLORS.gray[200],
  },
  secondaryButtonText: {
    color: COLORS.text.primary,
    fontSize: FONT_SIZES.SMALL,
    fontWeight: '600',
    textAlign: 'center',
  },
  estimateForm: {
    flex: 1,
  },
  estimateFormContent: {
    flex: 1,
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
  },

  // Template Modal Styles
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gray[100],
    padding: SPACING.SMALL,
    borderRadius: BORDER_RADIUS.SMALL,
    marginRight: SPACING.SMALL,
    width: 40,
    height: 40,
  },
  templateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.gray[100],
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
    borderRadius: BORDER_RADIUS.SMALL,
    marginRight: SPACING.MEDIUM,
  },
  templateButtonText: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.primary[500],
    fontWeight: '600',
    marginLeft: SPACING.TINY,
  },
  templateList: {
    flex: 1,
    paddingHorizontal: SPACING.LARGE,
    paddingVertical: SPACING.MEDIUM,
  },
  templateItem: {
    backgroundColor: COLORS.gray[50],
    padding: SPACING.MEDIUM,
    borderRadius: BORDER_RADIUS.MEDIUM,
    marginBottom: SPACING.MEDIUM,
    borderWidth: 1,
    borderColor: COLORS.gray[200],
  },
  templateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.SMALL,
  },
  templateTitle: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.text.primary,
    flex: 1,
  },
  templatePrice: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
    color: COLORS.primary[500],
  },
  templateDescription: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
    marginBottom: SPACING.SMALL,
  },
  templateDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  templateDetail: {
    fontSize: FONT_SIZES.SMALL,
    color: COLORS.text.secondary,
  },
});

export default HomeScreen;
