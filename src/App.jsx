import React, { useState, useEffect } from 'react';
import { pullPhoneSync } from './js/phone_sync.js';
import { useStore } from './js/store/useStore';

import Aura from './components/Aura';
import Header from './components/Header';
import TabBar from './components/TabBar';
import SettingsModal from './components/SettingsModal';
import PwaToast from './components/PwaToast';
import OnboardingCeremony from './components/OnboardingCeremony';
import HomeView from './components/HomeView';
import ExerciseView from './components/ExerciseView';
import RemindersView from './components/RemindersView';
import JournalView from './components/JournalView';
import ChatView from './components/ChatView';
import ZenView from './components/ZenView';
import { syncHealth, getDeviceId } from './js/rag_engine.js';

const VIEWS = {
  inicio: HomeView,
  ejercicio: ExerciseView,
  avisos: RemindersView,
  diario: JournalView,
  mensajes: ChatView,
};

export default function App() {
  // Selectores finos: App no se re-renderiza con cada evento de progreso de la IA
  const onboarded = useStore((s) => s.userData.onboarded);
  const activeView = useStore((s) => s.activeView);
  const initAI = useStore((s) => s.initAI);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Atajos de Apple: por URL (?steps=..&hrv=.., sólo llega si se abre en Safari) y
  // por Supabase (phone_sync), que sí llega a la app instalada.
  useEffect(() => {
    const health = useStore.getState().syncHealthFromParams();
    if (health) syncHealth(useStore.getState().healthData);
    const pull = () => {
      if (document.visibilityState !== 'visible') return;
      const st = useStore.getState();
      pullPhoneSync(getDeviceId(), st.setHealthData, st.setCalendarData);
    };
    pull();
    document.addEventListener('visibilitychange', pull);
    return () => document.removeEventListener('visibilitychange', pull);
  }, []);

  useEffect(() => {
    if (onboarded) initAI();
  }, [onboarded]);

  if (!onboarded) {
    return (
      <>
        <Aura />
        <OnboardingCeremony />
      </>
    );
  }

  const View = VIEWS[activeView] || HomeView;
  const isChat = activeView === 'mensajes';

  return (
    <div className="app-shell">
      <Aura />
      <PwaToast />
      <Header onOpenSettings={() => setIsSettingsOpen(true)} />
      <main className={`app-main ${isChat ? 'is-chat' : ''}`} key={activeView}>
        <View />
      </main>
      <TabBar />

      {activeView === 'zen' && <ZenView />}
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
}
