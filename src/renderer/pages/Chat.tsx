import ChatView from './ChatView';
export default function Chat(p: { lang: string; inbox: { prefill: string; autoSend: boolean } | null; clearInbox: () => void; showSources: boolean }) { return <ChatView {...p} />; }
