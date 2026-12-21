import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { auth, db } from '../services/firebase';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updateProfile,
  sendEmailVerification
} from 'firebase/auth';
import { syncTenancy, loadClaims, getClaims, getWorkspace, can } from '../services/tenancy';
import { readWorkspace } from '../services/workspaceApi';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { usePrincipalQuery } from '../hooks/usePrincipalQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [company, setCompany] = useState(null);
  const generation = useRef(0);
  const queryClient = useQueryClient();
  const claims = getClaims(), workspace = getWorkspace(), companyId = claims?.companyId;
  const companyQuery = usePrincipalQuery('rl-company-context', currentUser?.uid, [companyId || '', claims?.role || '', claims?.membershipId || '', workspace?.status || ''], () => readWorkspace('company'), {
    enabled: !loading && !!companyId && workspace?.status === 'company' && currentUser?.emailVerified === true, intervalMs: 60_000,
    current: uid => auth.currentUser?.uid === uid && auth.currentUser?.emailVerified === true && getClaims()?.companyId === companyId && getClaims()?.role === claims?.role && getClaims()?.membershipId === claims?.membershipId && getWorkspace()?.status === 'company',
  });
  useEffect(() => { if (companyQuery.data) setCompany(companyQuery.data.company); }, [companyQuery.data]);
  const authorizedCompany = async () => {
    const id = getClaims()?.companyId;
    if (!id || getWorkspace()?.status !== 'company' || !auth.currentUser?.emailVerified) return null;
    return (await readWorkspace('company')).company;
  };
  useEffect(() => {
    if (!currentUser) return;
    let active = true, pending = false;
    const refreshAccess = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      const previous = JSON.stringify([getClaims(), getWorkspace()]);
      try { await syncTenancy(); }
      catch { /* syncTenancy closes access on failure. */ }
      finally {
        if (active && previous !== JSON.stringify([getClaims(), getWorkspace()])) {
          queryClient.clear(); setCompany(null); setSessionVersion(v => v + 1);
          authorizedCompany().then(value => { if (active) setCompany(value); }).catch(() => {});
        }
        pending = false;
      }
    };
    const timer = setInterval(refreshAccess, 60000);
    window.addEventListener('focus', refreshAccess);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refreshAccess); };
  }, [currentUser, queryClient]);
  const refreshSession = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const ticket = ++generation.current;
    setLoading(true); setCompany(null); queryClient.clear();
    try {
      await user.reload(); await user.getIdToken(true); await syncTenancy();
      const [profile, activeCompany] = await Promise.all([getDoc(doc(db, 'users', user.uid)), authorizedCompany()]);
      if (ticket !== generation.current || auth.currentUser?.uid !== user.uid) return;
      setUserProfile(profile.exists() ? profile.data() : null); setCompany(activeCompany);
      setEmailVerified(user.emailVerified); setSessionVersion((version) => version + 1);
    } finally { if (ticket === generation.current) setLoading(false); }
  };

  // Sign up function
  const signup = async (email, password, userData) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      // Update the user's display name
      await updateProfile(user, {
        displayName: userData.name
      });

      // Create user profile in Firestore
      const userProfileData = {
        id: user.uid,
        email: user.email,
        name: userData.name,
        phoneNumber: userData.phoneNumber || '',
        businessName: userData.businessName || '',
        address: userData.address || '',
        services: userData.services || [],
        serviceCategories: userData.serviceCategories || [],
        notificationsEnabled: true,
        emailNotifications: true,
        smsNotifications: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        companyId: null // Set when a company is created; roles/claims are server-managed
      };

      await setDoc(doc(db, 'users', user.uid), userProfileData);
      // Invites are matched by verified email, so verification is required before joining a company.
      sendEmailVerification(user).catch((e) => console.error('Verification email failed', e));
      
      setUserProfile(userProfileData);
      toast.success('Account created successfully!');
      
      return { success: true, user };
    } catch (error) {
      console.error('Signup error:', error);
      
      // Provide cleaner, more professional error messages
      let errorMessage = 'Unable to create account. Please try again.';
      
      switch (error.code) {
        case 'auth/email-already-in-use':
          errorMessage = 'An account with this email already exists. Please sign in instead.';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Please enter a valid email address.';
          break;
        case 'auth/weak-password':
          errorMessage = 'Password should be at least 6 characters long.';
          break;
        case 'auth/operation-not-allowed':
          errorMessage = 'Account creation is currently disabled. Please contact support.';
          break;
        case 'auth/network-request-failed':
          errorMessage = 'Network error. Please check your connection and try again.';
          break;
        default:
          errorMessage = 'Unable to create account. Please check your information and try again.';
      }
      
      toast.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  };

  // Sign in function
  const signin = async (email, password) => {
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      const user = userCredential.user;
      // onAuthStateChanged resolves claims and loads the profile. A profile read
      // failure must not be reported as a rejected email/password sign-in.
      
      toast.success('Welcome back!');
      return { success: true, user };
    } catch (error) {
      console.error('Signin error:', error);
      
      // Provide cleaner, more professional error messages
      let errorMessage = 'An unexpected error occurred. Please try again.';
      
      switch (error.code) {
        case 'auth/user-not-found':
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          errorMessage = 'Incorrect email or password. Please check your credentials and try again.';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Please enter a valid email address.';
          break;
        case 'auth/user-disabled':
          errorMessage = 'This account has been disabled. Please contact support.';
          break;
        case 'auth/too-many-requests':
          errorMessage = 'Too many failed attempts. Please try again later.';
          break;
        case 'auth/network-request-failed':
          errorMessage = 'Network error. Please check your connection and try again.';
          break;
        default:
          errorMessage = 'Unable to sign in. Please check your credentials and try again.';
      }
      
      toast.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  };

  // Sign out function
  const logout = async () => {
    try {
      Object.keys(sessionStorage).filter(key => key.startsWith('rl-assistant:')).forEach(key => sessionStorage.removeItem(key));
      await signOut(auth);
      setUserProfile(null);
      toast.success('Signed out successfully');
    } catch (error) {
      console.error('Logout error:', error);
      toast.error('Error signing out');
    }
  };

  // Update user profile
  const updateUserProfile = async (updates) => {
    try {
      if (!currentUser) return { success: false, error: 'No user logged in' };

      const updatedProfile = {
        ...userProfile,
        ...updates,
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'users', currentUser.uid), updatedProfile, { merge: true });
      setUserProfile(updatedProfile);
      if (updates.companyId) await refreshSession();
      
      toast.success('Profile updated successfully');
      return { success: true };
    } catch (error) {
      console.error('Update profile error:', error);
      toast.error('Error updating profile');
      return { success: false, error: error.message };
    }
  };

  // Listen for auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const ticket = ++generation.current;
      setLoading(true);
      setCompany(null); setUserProfile(null); queryClient.clear();
      setCurrentUser(user);
      setEmailVerified(user?.emailVerified === true);
      
      if (user) {
        // Resolve tenancy claims before any data query runs so scope is correct from first render.
        try {
          await loadClaims(user);
          await syncTenancy();
        } catch (error) {
          console.error('Error resolving tenancy:', error);
        }
        try {
          const [userDoc, activeCompany] = await Promise.all([getDoc(doc(db, 'users', user.uid)), authorizedCompany()]);
          if (ticket !== generation.current || auth.currentUser?.uid !== user.uid) return;
          setUserProfile(userDoc.exists() ? userDoc.data() : null);
          setCompany(activeCompany);
        } catch (error) {
          console.error('Error fetching user profile:', error);
        }
      } else {
        await loadClaims(null);
        setUserProfile(null);
      }
      
      if (ticket === generation.current) setLoading(false);
    });

    return unsubscribe;
  }, [queryClient]);

  const value = {
    currentUser, company: workspaceAccessError(companyQuery.error) ? null : company,
    workspace: getWorkspace(), can, role: getClaims()?.role || null,
    userProfile,
    loading,
    signup,
    signin,
    logout,
    updateUserProfile, refreshSession, emailVerified, sessionVersion
  };

  return (
    <AuthContext.Provider value={value}>
      {loading ? <div role="status" aria-live="polite" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-gray-900"><img src="/logos/route-logistics-approved-circular-logo.png" alt="" className="h-14 w-14" /><strong className="text-xl">Route Logistics</strong><p>Loading your workspace…</p><div aria-hidden="true" className="h-1 w-48 overflow-hidden rounded-full bg-gray-200"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary-600" /></div></div> : children}
    </AuthContext.Provider>
  );
};
