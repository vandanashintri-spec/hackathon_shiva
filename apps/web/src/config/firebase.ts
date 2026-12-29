import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { clientEnv } from './env';

const { apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId } =
  clientEnv.firebase;

const firebaseConfig: FirebaseOptions | undefined =
  apiKey && authDomain && projectId && storageBucket && messagingSenderId && appId
    ? { apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId }
    : undefined;

export const firebaseApp: FirebaseApp | null = firebaseConfig
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;
