export interface Understanding { id: number; ts: number; app: string; title: string; activity: string; summary: string; tags: string; shot: string | null; status: string }
export interface Task { id: number; title: string; status: 'open' | 'done'; created: number; due: number | null; source_ids: string; origin: string; done_ts: number | null }
export interface Reminder { id: number; title: string; due: number; rrule: string | null; make_task: number; notified: number; lead_notified: number; done: number }
export interface ChatMsg { id: number; ts: number; role: 'user' | 'assistant'; content: string }
export interface CardAction { id: string; label: string }
export interface Card { id: string; kind: string; title: string; body: string; actions: CardAction[]; payload?: any }
export type JellyState = 'idle' | 'thinking' | 'sleep' | 'alert' | 'happy' | 'curious' | 'yawn' | 'listening' | 'speaking' | 'focus';
