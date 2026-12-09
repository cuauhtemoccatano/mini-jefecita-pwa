import React, { useState, useEffect } from 'react';
import { Sparkles, Activity, Clock, Zap, Leaf } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { useAI } from '../js/hooks/useAI';
import { useHealth } from '../js/hooks/useHealth';
import { getUpdateState, subscribeUpdate, checkForUpdate } from '../js/update_guard.js';

/**
 * HomeView (v4.1.0) - Neural React Edition
 * Dashboard principal con percepciones cognitivas en tiempo real.
 */
export default function HomeView() {
  const { userData, healthData, setView } = useStore();
  const { trend } = useHealth();
  const { isReady, generate, model, status, error } = useAI();
  const [insight, setInsight] = useState('');
  const [update, setUpdate] = useState(getUpdateState);
  useEffect(() => subscribeUpdate(setUpdate), []);

  // Insight cognitivo basado en biometría: una sola vez por sesión
  useEffect(() => {
    if (!isReady || insight) return;
    const prompt = `Escribe una sola frase corta (máximo 12 palabras), poética y alentadora, para ${userData.name}. Datos de hoy: HRV ${healthData.hrv} ms (bajo si < 45), ${healthData.steps} pasos.`;
    generate(prompt,
      (chunk) => setInsight(chunk),
      () => {},
      { saveToHistory: false, useHistory: false, useMemory: false }
    );
  }, [isReady]);

  const cards = [
    { 
      id: 'energy', 
      title: 'Energía Vital', 
      value: `${healthData?.energy || 85}%`, 
      icon: Zap, 
      color: 'text-yellow-400', 
      bg: 'bg-yellow-400/10' 
    },
    { 
      id: 'hrv', 
      title: 'Resiliencia', 
      value: `${healthData?.hrv || 52} ms`, 
      icon: Activity, 
      color: 'text-primary', 
      bg: 'bg-primary/10' 
    },
    { 
      id: 'streak', 
      title: 'Constancia', 
      value: `${userData.streak || 7} días`, 
      icon: Clock, 
      color: 'text-orange-400', 
      bg: 'bg-orange-400/10' 
    }
  ];

  return (
    <div className="space-y-10 animate-in fade-in duration-700">
      {/* Smart Suggestion Card */}
      <div className="bg-white/5 backdrop-blur-[30px] border border-white/10 rounded-[32px] p-8 mt-4 shadow-xl relative overflow-hidden group">
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-primary/20 blur-[60px] rounded-full group-hover:bg-primary/30 transition-all duration-1000"></div>
        <div className="relative z-10 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="text-primary animate-pulse" size={18} />
            <span className="text-[10px] font-bold text-primary uppercase tracking-[0.2em]">Percepción de {userData.jadeName}</span>
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight leading-tight min-h-[3.5rem]">
            {insight || "Sintonizando tu estado vital..."}
          </h2>
          <p className="text-sm text-neutral-400 leading-relaxed max-w-[280px]">
            {insight ? "Inferencia neural completada." : "Leyendo biometría y patrones..."}
          </p>
        </div>
      </div>

      {/* Sugerencia vital (HRV bajo o día muy activo) */}
      {trend && (
        <button
          onClick={() => setView(trend.view)}
          className="w-full text-left bg-primary/10 border border-primary/20 rounded-[28px] p-6 flex items-center gap-4 active:scale-[0.98] transition-all"
        >
          <div className="w-11 h-11 rounded-2xl bg-primary/20 flex items-center justify-center shrink-0">
            <Leaf className="text-primary" size={20} />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-white">{trend.title}</p>
            <p className="text-xs text-neutral-300 leading-snug">{trend.desc}</p>
          </div>
          <span className="text-xs font-bold text-primary">{trend.actionLabel}</span>
        </button>
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 gap-4">
        <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest pl-1">Signos Vitales</h3>
        <div className="grid grid-cols-2 gap-4">
          {cards.map(card => {
            const Icon = card.icon;
            return (
              <div key={card.id} className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-[28px] p-6 space-y-3">
                <div className={`w-10 h-10 rounded-2xl ${card.bg} flex items-center justify-center`}>
                  <Icon className={card.color} size={20} />
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">{card.title}</p>
                  <p className="text-xl font-bold text-white tracking-tight">{card.value}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quote / Reflection */}
      <div className="p-4 text-center italic">
        <p className="text-neutral-600 text-[13px] leading-relaxed">
          "La consciencia no es algo que se tiene, es algo que se es."
        </p>
      </div>

      {/* Versión instalada + estado de la IA (referencia para saber si la app está actualizada) */}
      <div className="text-center space-y-1 pb-2">
        <p className="text-[11px] font-semibold text-neutral-500 tracking-wider">
          v{__APP_VERSION__} · build {__BUILD_ID__}
          {update.latest && !update.stale && <span className="text-primary/70"> · al día</span>}
        </p>
        {update.stale && (
          <button
            onClick={() => { sessionStorage.removeItem('mqa_reloaded_for_build'); checkForUpdate({ force: true }); }}
            className="text-[11px] font-bold text-primary underline underline-offset-2"
          >
            Hay una versión nueva (v{update.latest}) · Actualizar
          </button>
        )}
        <p className="text-[10px] text-neutral-600">
          IA: {error
            ? 'error al cargar'
            : isReady && model
              ? `${model.modelLabel} · ${model.device === 'webgpu' ? 'GPU' : 'CPU'} · ${model.dtype}`
              : status || 'inactiva'}
        </p>
      </div>
    </div>
  );
}
