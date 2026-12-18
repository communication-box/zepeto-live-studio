import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { boot } from './api';
import './styles.css';

const root = createRoot(document.getElementById('app')!);
boot()
  .then(() => root.render(<App />))
  .catch((e) => root.render(<div style={{ padding: 40, color: '#fff' }}>프로그램을 시작하지 못했습니다: {String(e.message || e)}</div>));
