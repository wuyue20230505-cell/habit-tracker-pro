import { useState, useEffect, useRef } from 'react';
import { onToast } from '../utils/toast';

export default function ToastHost() {
  const [msg, setMsg] = useState('');
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return onToast((m) => {
      setMsg(m);
      setVisible(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setVisible(false);
        timerRef.current = null;
      }, 2400);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="fixed bottom-24 inset-x-0 z-[90] flex justify-center px-4 pointer-events-none">
      <div className="bg-black/80 text-white rounded-full px-5 py-2.5 text-sm shadow-lg max-w-sm text-center">
        {msg}
      </div>
    </div>
  );
}
