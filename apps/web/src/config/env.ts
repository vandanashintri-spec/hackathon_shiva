const optionalValue = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const clientEnv = {
  supabaseUrl: optionalValue(import.meta.env.VITE_SUPABASE_URL),
  supabasePublishableKey: optionalValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
  aiServiceUrl: optionalValue(import.meta.env.VITE_AI_SERVICE_URL),
  geoapifyApiKey: optionalValue(import.meta.env.VITE_GEOAPIFY_API_KEY),
  firebase: {
    apiKey: optionalValue(import.meta.env.VITE_FIREBASE_API_KEY),
    authDomain: optionalValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: optionalValue(import.meta.env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: optionalValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: optionalValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: optionalValue(import.meta.env.VITE_FIREBASE_APP_ID),
  },
  cloudinaryCloudName: optionalValue(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME),
} as const;

export const isSupabaseConfigured = Boolean(
  clientEnv.supabaseUrl && clientEnv.supabasePublishableKey,
);
