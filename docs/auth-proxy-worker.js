// Cloudflare Worker: serves Firebase's sign-in pages from our own domain.
// Routes: time.narzangelo.com/__/*,  pera.narzangelo.com/__/*  and  coach.narzangelo.com/__/*
// Why: iPhone Safari and home screen apps block Google sign-in when the app and the
// sign-in page (time-log-110526.firebaseapp.com) are on different sites. With this,
// the apps set authDomain to their own host and the sign-in page is same-site.
const FIREBASE = "https://time-log-110526.firebaseapp.com";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/__/")) return fetch(request);
    const target = FIREBASE + url.pathname + url.search;
    return fetch(new Request(target, request));
  },
};
