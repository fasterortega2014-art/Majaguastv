import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.addEventListener(
  'unhandledrejection',
  (ev) => {
    const reason = ev.reason;
    const stack = typeof reason?.stack === 'string' ? reason.stack : '';
    const message = typeof reason?.message === 'string' ? reason.message : '';
    if (
      stack.includes('chrome-extension://') &&
      message.includes('Cannot set property fetch')
    ) {
      ev.preventDefault();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);
