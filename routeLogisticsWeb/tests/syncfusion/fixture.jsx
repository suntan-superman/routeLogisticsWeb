import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerLicense } from '@syncfusion/ej2-base';
import CalendarPage from '../../src/pages/CalendarPage.jsx';
import '../../src/index.css';
import '../../src/theme.css';
if (import.meta.env.VITE_SYNCFUSION_LICENSE_KEY) registerLicense(import.meta.env.VITE_SYNCFUSION_LICENSE_KEY);
createRoot(document.getElementById('root')).render(<CalendarPage />);
