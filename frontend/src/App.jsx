import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/context/AuthProvider';
import { SessionRoutes } from '@/routes/SessionRoutes';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SessionRoutes />
      </AuthProvider>
      <Toaster theme="light" richColors position="bottom-right" />
    </BrowserRouter>
  );
}
