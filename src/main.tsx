import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initFoundryEducationRuntime} from './lib/foundryEducationRuntime';
import {sharedContextManager} from './services/SharedContextManager';
import './index.css';
import './styles/student-ui.css';
import './styles/spatial-glass.css';
import './styles/student-hub.css';
import './styles/touch-targets.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// CONNECT-02: join the Slate education ecosystem (context sync with
// FOUNDRY Class / FOUNDRY Notebook). No-ops safely in standalone mode.
const eduBridge = initFoundryEducationRuntime();
(window as unknown as { __slateEduBridge?: unknown }).__slateEduBridge = eduBridge;
(window as unknown as { __foundrySharedContext?: unknown }).__foundrySharedContext = sharedContextManager;
