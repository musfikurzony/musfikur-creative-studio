import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { AppErrorBoundary } from './app/ErrorScreens';
import { createRouter } from './app/router';
import { notify } from './stores/notificationStore';
import { errorMessage } from './stores/errorMessage';
import './styles/index.css';

// Safety net: a failure nobody handled is shown to the user instead of disappearing.
window.addEventListener('unhandledrejection', (event) => {
  notify({ tone: 'error', title: 'Something went wrong', detail: errorMessage(event.reason) });
});

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <RouterProvider router={createRouter()} />
    </AppErrorBoundary>
  </StrictMode>,
);
