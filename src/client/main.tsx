import '@fontsource-variable/fraunces';
import '@fontsource-variable/manrope';
import './style.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { Lab } from './Lab.tsx';
import { useStore } from './store.ts';
import { act } from './net.ts';

// Test hook for the acceptance script (read-only view of the public state).
if (localStorage.getItem('mm:test') === '1') Object.assign(window, { __mm: useStore, __mmAct: act });

import { loadFigureOverrides } from './three/figures.ts';

loadFigureOverrides().then(ids => { if (ids.length) useStore.setState(s => ({ figureVersion: s.figureVersion + 1 })); });

const root = createRoot(document.getElementById('root')!);
root.render(new URLSearchParams(location.search).has('lab') ? <Lab /> : <App />);
