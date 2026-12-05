import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Framework7 from 'framework7/lite-bundle';
import Framework7React from 'framework7-react';
import 'framework7/css/bundle';
import './theme/tokens.css';
import './theme/app.css';
import { App } from './app/App';

Framework7.use(Framework7React);

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app root element');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
