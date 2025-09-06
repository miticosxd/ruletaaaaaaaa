import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Copy, Play, Users, Trash2, Share2, Check, RefreshCcw, LogOut } from "lucide-react";
import { initializeApp } from "firebase/app";
import {
  getDatabase,
  ref,
  onValue,
  push,
  set,
  remove,
  serverTimestamp,
} from "firebase/database";

/**
 * 🚀 Cómo usar esta página
 * 1) Crea un proyecto en Firebase -> Realtime Database (modo bloqueado) y agrega una app web.
 * 2) Copia la config de Firebase y reemplaza abajo en firebaseConfig.
 * 3) Sube este archivo a Vite/Next/Stackblitz/Netlify. Con Vite basta: `npm create vite@latest`, React+JS, pega este componente en `src/App.jsx`.
 * 4) Inicia la app y crea una sala. Copia el link y compártelo en tu chat del live para que se unan.
 *
 * Seguridad básica: Las llaves de Firebase web pueden estar públicas; protege la DB con reglas que limiten a una sala activa.
 */

// ⛅ Reemplaza con tu configuración de Firebase Web
const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_DOMINIO.firebaseapp.com",
  databaseURL: "https://TU_PROYECTO-default-rtdb.firebaseio.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.appspot.com",
  messagingSenderId: "TU_ID",
  appId: "TU_APP_ID",
};

// Inicializa Firebase (evita doble init en hot-reload)
let app;
try {
  app = initializeApp(firebaseConfig);
} catch (e) {
  // ignore if already initialized
}
const db = getDatabase();

function randomCode(len = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function useRoom(roomId) {
  const [participants, setParticipants] = useState([]);
  const [roomExists, setRoomExists] = useState(false);
  const [spins, setSpins] = useState([]);

  useEffect(() => {
    if (!roomId) return;
    const roomRef = ref(db, `rooms/${roomId}`);
    const partRef = ref(db, `rooms/${roomId}/participants`);
    const spinsRef = ref(db, `rooms/${roomId}/spins`);

    const unsubRoom = onValue(roomRef, (snap) => setRoomExists(snap.exists()));
    const unsubPart = onValue(partRef, (snap) => {
      const val = snap.val() || {};
      const arr = Object.entries(val).map(([id, v]) => ({ id, ...v }));
      arr.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setParticipants(arr);
    });
    const unsubSpins = onValue(spinsRef, (snap) => {
      const val = snap.val() || {};
      const arr = Object.entries(val).map(([id, v]) => ({ id, ...v }));
      arr.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setSpins(arr);
    });

    return () => {
      unsubRoom();
      unsubPart();
      unsubSpins();
    };
  }, [roomId]);

  return { participants, roomExists, spins };
}

function createRoom(roomId) {
  const roomRef = ref(db, `rooms/${roomId}`);
  return set(roomRef, {
    createdAt: serverTimestamp(),
    active: true,
  });
}

function joinRoom(roomId, name) {
  const partRef = ref(db, `rooms/${roomId}/participants`);
  const entry = push(partRef);
  return set(entry, { name: name.trim(), createdAt: serverTimestamp() });
}

function recordSpin(roomId, winner) {
  const spinsRef = ref(db, `rooms/${roomId}/spins`);
  const entry = push(spinsRef);
  return set(entry, { winner, createdAt: serverTimestamp() });
}

function clearParticipants(roomId) {
  return remove(ref(db, `rooms/${roomId}/participants`));
}

function deleteRoom(roomId) {
  return remove(ref(db, `rooms/${roomId}`));
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text);
}

function useQuery() {
  return useMemo(() => new URLSearchParams(window.location.search), []);
}

export default function App() {
  const query = useQuery();
  const [roomId, setRoomId] = useState(query.get("room") || "");
  const [isHost, setIsHost] = useState(!query.get("room"));
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState(null);
  const [removeWinner, setRemoveWinner] = useState(true);
  const { participants, roomExists, spins } = useRoom(roomId);
  const spinInterval = useRef(null);

  // Crear sala si eres host sin room en la URL
  useEffect(() => {
    if (isHost && !roomId) {
      const id = randomCode();
      setRoomId(id);
      createRoom(id);
      const url = `${window.location.origin}${window.location.pathname}?room=${id}`;
      window.history.replaceState({}, "", url);
    }
  }, [isHost, roomId]);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;

  const handleCopy = () => {
    copyToClipboard(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!roomId) return;
    await joinRoom(roomId, name);
    setName("");
  };

  const handleSpin = async () => {
    if (spinning || participants.length === 0) return;
    setWinner(null);
    setSpinning(true);

    // Animación de ruleta "texto que rota"
    const names = participants.map((p) => p.name);
    let i = 0;
    spinInterval.current = setInterval(() => {
      setWinner(names[i % names.length]);
      i++;
    }, 80);

    // Duración total 3.2s con easing casero
    setTimeout(async () => {
      clearInterval(spinInterval.current);
      // Selección justa al final
      const idx = Math.floor(Math.random() * participants.length);
      const finalWinner = participants[idx];
      setWinner(finalWinner.name);
      await recordSpin(roomId, finalWinner.name);
      if (removeWinner) {
        await remove(ref(db, `rooms/${roomId}/participants/${finalWinner.id}`));
      }
      setSpinning(false);
    }, 3200);
  };

  const handleNewRoom = async () => {
    if (roomId) await deleteRoom(roomId);
    const id = randomCode();
    await createRoom(id);
    setRoomId(id);
    setWinner(null);
    const url = `${window.location.origin}${window.location.pathname}?room=${id}`;
    window.history.replaceState({}, "", url);
  };

  const HostPanel = () => (
    <div className="w-full max-w-5xl mx-auto grid md:grid-cols-2 gap-6">
      <div className="bg-white/70 backdrop-blur border rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-semibold flex items-center gap-2"><Users className="w-5 h-5"/>Participantes ({participants.length})</h2>
          <button
            className="px-3 py-2 text-sm rounded-xl border hover:bg-gray-50 flex items-center gap-2"
            onClick={() => clearParticipants(roomId)}
            title="Vaciar lista"
          >
            <Trash2 className="w-4 h-4"/> Limpiar
          </button>
        </div>
        <div className="max-h-72 overflow-auto pr-1">
          {participants.length === 0 ? (
            <p className="text-gray-500 text-sm">Aún no hay participantes. Comparte el link para que se unan.</p>
          ) : (
            <ul className="space-y-2">
              {participants.map((p, i) => (
                <li key={p.id} className="px-3 py-2 rounded-xl border bg-white flex items-center justify-between">
                  <span className="truncate">{i + 1}. {p.name}</span>
                  <button className="text-xs text-red-500" onClick={() => remove(ref(db, `rooms/${roomId}/participants/${p.id}`))}>quitar</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="w-4 h-4" checked={removeWinner} onChange={(e) => setRemoveWinner(e.target.checked)} />
            Eliminar al ganador al sortear
          </label>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            onClick={handleSpin}
            disabled={spinning || participants.length === 0}
            className="px-4 py-3 rounded-2xl bg-black text-white flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Play className="w-5 h-5"/> ¡Girar ruleta!
          </button>
          <button
            onClick={handleNewRoom}
            className="px-4 py-3 rounded-2xl border flex items-center justify-center gap-2"
          >
            <RefreshCcw className="w-5 h-5"/> Nueva sala
          </button>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold mb-2">Historial</h3>
          <div className="flex flex-wrap gap-2">
            {spins.length === 0 ? (
              <span className="text-gray-500 text-sm">Sin sorteos aún.</span>
            ) : (
              spins.map((s) => (
                <span key={s.id} className="px-2 py-1 rounded-xl border bg-white text-sm">{s.winner}</span>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="bg-white/70 backdrop-blur border rounded-2xl p-5 shadow-sm flex flex-col items-center justify-between">
        <div className="w-full text-center">
          <h2 className="text-xl font-semibold mb-2">Enlace de invitación</h2>
          <p className="text-sm text-gray-600 mb-3">Comparte este link en el chat de tu live para que se unan:</p>
          <div className="rounded-2xl border p-3 flex items-center justify-between gap-3 bg-white">
            <code className="text-xs md:text-sm break-all">{inviteUrl}</code>
            <button onClick={handleCopy} className="px-3 py-2 rounded-xl border flex items-center gap-2">
              {copied ? <Check className="w-4 h-4"/> : <Copy className="w-4 h-4"/>}
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>

        <div className="w-full mt-8 text-center">
          <h3 className="text-sm text-gray-600 mb-1">Vista pública (lo que ven tus seguidores)</h3>
          <PublicJoin roomId={roomId} previewOnly />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-100 text-gray-900 p-5">
      <div className="max-w-5xl mx-auto">
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-black text-white grid place-items-center font-bold">R</div>
            <div>
              <h1 className="text-2xl font-bold leading-tight">Ruleta de Sorteos en Vivo</h1>
              <p className="text-sm text-gray-600">Crea una sala, comparte el link y sortea en tiempo real.</p>
            </div>
          </div>
          <a
            href={inviteUrl}
            className="hidden md:inline-flex px-4 py-2 rounded-2xl border items-center gap-2"
          >
            <Share2 className="w-4 h-4"/> Abrir enlace público
          </a>
        </header>

        {/* Si llegó con ?room=, es vista de público */}
        {query.get("room") && !isHost ? (
          <PublicJoin roomId={roomId} />
        ) : (
          <HostPanel />
        )}

        <footer className="text-center text-xs text-gray-500 mt-10">
          <p>
            Consejo: Fija esta página en tu transmisión y muestra la ruleta al girar. Configura reglas de Firebase para evitar spam.
          </p>
        </footer>
      </div>

      {/* Overlay de ruleta */}
      <AnimatePresence>
        {spinning && (
          <motion.div className="fixed inset-0 bg-black/60 backdrop-blur-sm grid place-items-center z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} className="bg-white rounded-3xl p-6 w-[min(92vw,700px)] border shadow-xl">
              <h3 className="text-lg font-semibold mb-3 text-center">Girando…</h3>
              <div className="border rounded-2xl p-5 bg-gradient-to-b from-gray-50 to-white">
                <motion.div
                  initial={{ y: 0 }}
                  animate={{ y: [0, -8, 0] }}
                  transition={{ duration: 0.8, repeat: Infinity, ease: "easeInOut" }}
                  className="text-center text-3xl font-bold min-h-[2.5em] grid place-items-center"
                >
                  {winner || ""}
                </motion.div>
                <p className="text-center text-xs text-gray-500 mt-2">Elegirá 1 ganador al finalizar.</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PublicJoin({ roomId, previewOnly }) {
  const { participants, roomExists } = useRoom(roomId);
  const [name, setName] = useState("");
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);

  const onJoin = async (e) => {
    e?.preventDefault?.();
    if (!name.trim()) return;
    setJoining(true);
    await joinRoom(roomId, name);
    setJoining(false);
    setJoined(true);
    setName("");
  };

  if (!roomExists) {
    return (
      <div className="w-full max-w-xl mx-auto text-center p-6 border rounded-2xl bg-white">
        <p className="text-gray-600">Sala no encontrada. Pide al host un nuevo enlace.</p>
      </div>
    );
  }

  return (
    <div className={`w-full max-w-xl mx-auto ${previewOnly ? "pointer-events-none opacity-80" : ""}`}>
      <div className="border rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-center mb-1">Únete al sorteo</h2>
        <p className="text-sm text-gray-600 text-center mb-4">Ingresa tu nombre para participar.</p>

        <form onSubmit={onJoin} className="flex gap-2">
          <input
            type="text"
            placeholder="Tu nombre o usuario"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 rounded-xl border px-3 py-2"
            maxLength={40}
            disabled={joined || joining || previewOnly}
          />
          <button
            type="submit"
            disabled={joined || joining || previewOnly}
            className="px-4 py-2 rounded-xl bg-black text-white flex items-center gap-2 disabled:opacity-50"
          >
            {joined ? <Check className="w-4 h-4"/> : <Share2 className="w-4 h-4"/>}
            {joined ? "¡Anotado!" : joining ? "Enviando…" : "Unirme"}
          </button>
        </form>

        <div className="mt-5">
          <h3 className="text-sm font-semibold mb-2 flex items-center gap-2"><Users className="w-4 h-4"/> Participantes ({participants.length})</h3>
          <div className="max-h-48 overflow-auto border rounded-xl">
            {participants.length === 0 ? (
              <div className="p-3 text-sm text-gray-500">Aún no hay participantes.</div>
            ) : (
              <ul className="divide-y">
                {participants.map((p, i) => (
                  <li key={p.id} className="px-3 py-2 text-sm flex items-center justify-between">
                    <span className="truncate">{i + 1}. {p.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {!previewOnly && (
          <p className="text-[11px] text-gray-500 mt-4 text-center">
            Al enviar aceptas aparecer en la lista pública del sorteo de esta sala.
          </p>
        )}
      </div>
    </div>
  );
}

// 📜 Reglas sugeridas para Realtime Database (pégalas en Firebase -> Database -> Rules)
// {
//   "rules": {
//     ".read": true,
//     "rooms": {
//       "$room": {
//         ".write": "newData.child('participants').val() != null || newData.child('spins').val() != null || auth != true",
//         "participants": { ".indexOn": ["createdAt"] },
//         "spins": { ".indexOn": ["createdAt"] }
//       }
//     }
//   }
// }
