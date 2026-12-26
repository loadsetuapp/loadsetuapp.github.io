// ===== LoadSetu configuration =====
// Firebase Console → Project settings → Your apps → Web app → copy the values here.
export const firebaseConfig = {
  apiKey: "AIzaSyDP31JpTmYvz6rTSrd0MegPIdr6Pf_eIBQ",
  authDomain: "loadsetu-c5de6.firebaseapp.com",
  projectId: "loadsetu-c5de6",
  storageBucket: "loadsetu-c5de6.firebasestorage.app",
  messagingSenderId: "950860615577",
  appId: "1:950860615577:web:2dc39120839ee706f24d08"
};
// Login methods shown on the login screen (turn them on in Firebase → Authentication → Sign-in method)
export const LOGIN = { google: true, phone: false };   // FREE version: Google login only. Set phone: true later (needs Firebase billing for SMS)
// Support contact shown in the app
export const SUPPORT = { phone: "+91 98711 98703", whatsapp: "919871198703" };
// Platform fee collection by UPI. Put your UPI ID here (e.g. 9871198703@ybl). Payee name is shown to customers before they pay.
export const UPI = { id: "psbhardwaj2209@oksbi", name: "Purushotam Bhardwaj" };
// Brand line shown under the LoadSetu logo
export const BRAND = { owner: "Purushotam Bhardwaj" };
