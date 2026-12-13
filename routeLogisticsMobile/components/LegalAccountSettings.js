import React, { useState } from 'react';
import { Alert, Linking, Platform, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useTheme } from '../theme/ThemeProvider';
import { GlassCard } from './Glass';
import DeleteAccountSettings from './DeleteAccountSettings';
import { aboutAppMessage } from '../services/appInfo';

// Account controls remain reachable even when company membership is pending or
// removed. This section does not request company data or grant workspace access.
export default function LegalAccountSettings() {
  const { palette } = useTheme();
  const [error, setError] = useState('');
  const open = async (url, label) => {
    setError('');
    try { await Linking.openURL(url); }
    catch { setError(`Could not open ${label}. Try again, or open ${url} in your browser.`); }
  };
  const row = (label, icon, action) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={action} style={{ minHeight: Platform.OS === 'ios' ? 44 : 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}><Ionicons name={icon} size={20} color={palette.accent} /><Text style={{ flex: 1, color: palette.text, fontSize: 15 }}>{label}</Text><Ionicons name="chevron-forward-outline" size={18} color={palette.secondary} /></Pressable>;
  return <View style={{ gap: 16 }}>
    <Text style={{ fontSize: 13, fontWeight: '700', color: palette.secondary, letterSpacing: 1, textTransform: 'uppercase', marginTop: 8 }}>Legal &amp; account</Text>
    <GlassCard>
      {row('About Route Logistics', 'information-circle-outline', () => Alert.alert('About Route Logistics', aboutAppMessage({ application: Application, config: Constants.expoConfig, executionEnvironment: Constants.executionEnvironment, platform: Platform }), [{ text: 'Close', style: 'cancel' }], { cancelable: true }))}
      {row('Privacy policy', 'shield-checkmark-outline', () => open('https://route-logistics.com/privacy', 'the privacy policy'))}
      {row('Terms of service', 'document-text-outline', () => open('https://route-logistics.com/terms', 'the terms of service'))}
      {!!error && <Text accessibilityRole="alert" style={{ color: palette.danger, lineHeight: 21 }}>{error}</Text>}
    </GlassCard>
    <DeleteAccountSettings />
  </View>;
}
