import React from 'react';
import { House, Activity, Bell, BookOpen, MessageCircle } from 'lucide-react';
import { useStore } from '../js/store/useStore';

export const TABS = [
  { id: 'inicio', label: 'Inicio', icon: House },
  { id: 'ejercicio', label: 'Salud', icon: Activity },
  { id: 'avisos', label: 'Avisos', icon: Bell },
  { id: 'diario', label: 'Diario', icon: BookOpen },
  { id: 'mensajes', label: 'Conversar', icon: MessageCircle },
];

/** Navegación: barra inferior en iPhone, riel lateral en iPad, barra lateral en Mac. */
export default function TabBar() {
  const activeView = useStore((s) => s.activeView);
  const setView = useStore((s) => s.setView);

  return (
    <nav className="app-nav" aria-label="Secciones">
      {TABS.map(({ id, label, icon: Icon }) => {
        const active = activeView === id;
        return (
          <button
            key={id}
            className="tab"
            aria-current={active ? 'page' : undefined}
            onClick={() => setView(id)}
          >
            <Icon size={24} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
