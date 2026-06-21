import axios from 'axios';

// One configured axios instance used for ALL backend calls.
//
//   baseURL          -> the Express API origin (different port = different
//                       origin, so every call is cross-origin -> CORS applies).
//   withCredentials  -> THE crucial bit: tells the browser to SEND the session
//                       cookie on requests and STORE Set-Cookie from responses.
//                       Without it, axios calls would be anonymous and login
//                       would never "stick". (The backend must also return
//                       Access-Control-Allow-Credentials:true — see app.js.)
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  withCredentials: true,
});

// --- The three things the frontend does over axios -------------------------

// Who am I? Called on load to discover if there's an active session.
export async function fetchMe() {
  const { data } = await api.get('/api/me');
  return data; // { authenticated:false } | { authenticated:true, user, portal }
}

// Start login: ask the backend for the Okta URL for this email+portal.
// We get a URL back over axios; the actual redirect to Okta is a browser
// navigation (axios/XHR cannot perform the cross-origin login redirect).
export async function startLogin(email, portal) {
  const { data } = await api.post('/auth/login/start', { email, portal });
  return data.authorizationUrl;
}

// Log out: destroy the server-side session + clear the cookie.
export async function logout() {
  await api.post('/api/logout');
}

export default api;
