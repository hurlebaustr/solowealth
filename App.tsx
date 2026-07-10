
import React, { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { AutosaveBanner } from './components/AutosaveBanner';
import { initAutosave } from './services/autosaveService';
import { applyTheme, getStoredTheme } from './hooks/useTheme';
import { Dashboard } from './pages/Dashboard';
import { Expenses } from './pages/Expenses';
import { Income } from './pages/Income';
import { Budget } from './pages/Budget';
import { Goals } from './pages/Goals';
import { Assets } from './pages/Assets';
import { Settings } from './pages/Settings';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => (
  <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
    <Sidebar />
    <main className="flex-1 p-8 pt-16">
      <div className="max-w-7xl mx-auto">
        <AutosaveBanner />
        {children}
      </div>
    </main>
  </div>
);

function App() {
  useEffect(() => {
    applyTheme(getStoredTheme());
    void initAutosave();
  }, []);

  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/income" element={<Income />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/assets" element={<Assets />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}

export default App;
