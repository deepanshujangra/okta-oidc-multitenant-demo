import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './auth';
import RequireAuth from './components/RequireAuth';
import Login from './pages/Login';
import Portal from './pages/Portal';

// Frontend routes mirror the backend's PORTALS map:
//   /            user login        /dashboard  user portal   (protected)
//   /admin/login admin login       /admin      admin portal  (protected)
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Login portal="user" />} />
          <Route path="/admin/login" element={<Login portal="admin" />} />
          <Route
            path="/dashboard"
            element={
              <RequireAuth portal="user">
                <Portal portal="user" />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth portal="admin">
                <Portal portal="admin" />
              </RequireAuth>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
