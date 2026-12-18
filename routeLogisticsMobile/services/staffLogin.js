import { httpsCallable } from 'firebase/functions';
import { signInWithCustomToken } from 'firebase/auth';
import { auth, functions } from '../constants/firebase';

const OTP_REQUEST_TIMEOUT_MS = 20000;

export async function requestStaffCode(email) {
  const result = await httpsCallable(functions, 'rlRequestStaffOTP', { timeout: OTP_REQUEST_TIMEOUT_MS })({ email: email.trim().toLowerCase() });
  return result.data;
}
export async function signInWithStaffCode(challengeId, code) {
  const result = await httpsCallable(functions, 'rlVerifyStaffOTP', { timeout: OTP_REQUEST_TIMEOUT_MS })({ challengeId, code });
  return signInWithCustomToken(auth, result.data.token);
}
