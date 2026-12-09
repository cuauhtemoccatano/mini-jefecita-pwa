import React, { useEffect, useRef, useState } from 'react';
import { Plus, Circle, CheckCircle2, X } from 'lucide-react';

const KEY = 'mqa_reminders';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (list) => localStorage.setItem(KEY, JSON.stringify(list));

export default function RemindersView() {
  const [tasks, setTasks] = useState(load);
  const [input, setInput] = useState('');
  const [removed, setRemoved] = useState(null); // { task, index } para deshacer
  const undoTimer = useRef(null);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const update = (next) => { setTasks(next); save(next); };

  const add = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    update([...tasks, { id: Date.now(), text, completed: false, date: new Date().toISOString() }]);
    setInput('');
    window.navigator?.vibrate?.(10);
  };

  const toggle = (id) => {
    update(tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
    window.navigator?.vibrate?.(8);
  };

  const remove = (id) => {
    const index = tasks.findIndex((t) => t.id === id);
    if (index < 0) return;
    setRemoved({ task: tasks[index], index });
    update(tasks.filter((t) => t.id !== id));
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), 5000);
  };

  const undo = () => {
    if (!removed) return;
    const next = tasks.slice();
    next.splice(removed.index, 0, removed.task);
    update(next);
    setRemoved(null);
  };

  const pending = tasks.filter((t) => !t.completed);
  const done = tasks.filter((t) => t.completed);

  const Item = ({ task }) => (
    <li className="row !gap-2 !py-1 !pl-1">
      <button
        className="icon-btn"
        role="checkbox"
        aria-checked={task.completed}
        aria-label={task.completed ? `Marcar pendiente: ${task.text}` : `Marcar hecho: ${task.text}`}
        onClick={() => toggle(task.id)}
      >
        {task.completed
          ? <CheckCircle2 size={24} className="text-accent" />
          : <Circle size={24} strokeWidth={1.6} className="text-fg-3" />}
      </button>
      <span className={`min-w-0 flex-1 break-words text-[16px] ${task.completed ? 'text-fg-3 line-through' : ''}`}>
        {task.text}
      </span>
      <button className="icon-btn" aria-label={`Borrar: ${task.text}`} onClick={() => remove(task.id)}>
        <X size={18} className="text-fg-3" />
      </button>
    </li>
  );

  return (
    <div className="view">
      <form onSubmit={add} className="enter mt-2 flex gap-2">
        <label className="sr-only" htmlFor="new-reminder">Nuevo aviso</label>
        <input
          id="new-reminder"
          type="text"
          className="field flex-1"
          placeholder="¿Qué te recuerdo?"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="submit" className="btn-primary !px-4" disabled={!input.trim()} aria-label="Agregar aviso">
          <Plus size={22} />
        </button>
      </form>

      <div className="h-12 pt-2" aria-live="polite">
        {removed && (
          <div className="flex items-center justify-between rounded-full bg-raised py-1 pl-4 pr-1 text-[14px]">
            <span className="truncate text-fg-2">Borré “{removed.task.text}”</span>
            <button className="btn-quiet !min-h-9 !bg-transparent text-accent" onClick={undo}>Deshacer</button>
          </div>
        )}
      </div>

      {pending.length ? (
        <>
          <h2 className="section-title !mt-2">Pendientes</h2>
          <ul className="group">{pending.map((t) => <Item key={t.id} task={t} />)}</ul>
        </>
      ) : (
        <div className="mt-10 text-center">
          <p className="font-round text-[20px] font-semibold">Nada pendiente</p>
          <p className="mt-1 text-[15px] text-fg-2">Escribe arriba lo que no quieras olvidar.</p>
        </div>
      )}

      {done.length > 0 && (
        <>
          <h2 className="section-title">Hechos</h2>
          <ul className="group">{done.map((t) => <Item key={t.id} task={t} />)}</ul>
        </>
      )}
    </div>
  );
}
