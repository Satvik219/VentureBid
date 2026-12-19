import { useEffect, useId, useRef, useState } from 'react';
import './startup-chat-mascot.css';

const prompts = ['Have a question!?', 'Want to know more?', 'Curious about this startup?'];

export function StartupChatMascot() {
  const id = useId();
  const [waving, setWaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [bubbleSide, setBubbleSide] = useState('right');
  const [prompt, setPrompt] = useState(prompts[0]);
  const mascotRef = useRef(null);
  const fill = (name) => `url(#${id}-${name})`;

  useEffect(() => {
    let nextWave;
    let finishWave;
    const invite = () => {
      const mascot = mascotRef.current;
      const card = mascot?.parentElement;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (
        mascot &&
        card &&
        !reducedMotion &&
        (mascot.offsetLeft < 12 || mascot.offsetLeft > card.clientWidth - mascot.offsetWidth - 12)
      ) {
        nextWave = window.setTimeout(invite, 250);
        return;
      }
      if (mascot && card) {
        const onRightHalf = mascot.offsetLeft + mascot.offsetWidth / 2 > card.clientWidth / 2;
        setBubbleSide(onRightHalf ? 'left' : 'right');
      }
      setPrompt(prompts[Math.floor(Math.random() * prompts.length)]);
      setWaving(true);
      setSpeaking(true);
      finishWave = window.setTimeout(() => {
        setWaving(false);
        setSpeaking(false);
        nextWave = window.setTimeout(invite, 5000 + Math.random() * 7000);
      }, 2000);
    };
    nextWave = window.setTimeout(invite, 1800 + Math.random() * 3000);
    return () => {
      window.clearTimeout(nextWave);
      window.clearTimeout(finishWave);
    };
  }, []);

  return (
    <span
      ref={mascotRef}
      className={`startup-chat-mascot${speaking ? ' is-speaking' : ''}`}
      aria-hidden="true"
    >
      <span
        className={`startup-chat-mascot__bubble is-${bubbleSide}${speaking ? ' is-visible' : ''}`}
      >
        {prompt}
      </span>
      <svg viewBox="0 0 84 92" width="48" height="48" focusable="false">
        <defs>
          <linearGradient id={`${id}-shell`} x2="0" y2="1">
            <stop offset="0" stopColor="#fff" />
            <stop offset=".53" stopColor="#f9fbff" />
            <stop offset="1" stopColor="#bac9e0" />
          </linearGradient>
          <linearGradient id={`${id}-visor`} x2=".7" y2="1">
            <stop offset="0" stopColor="#3a526f" />
            <stop offset=".56" stopColor="#172339" />
            <stop offset="1" stopColor="#101729" />
          </linearGradient>
          <radialGradient id={`${id}-cyan`}>
            <stop offset="0" stopColor="#a5fbff" stopOpacity=".95" />
            <stop offset=".48" stopColor="#43dcfa" stopOpacity=".65" />
            <stop offset="1" stopColor="#26d6ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-cheek`}>
            <stop offset="0" stopColor="#ff9cbc" stopOpacity=".8" />
            <stop offset="1" stopColor="#f46ba2" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-shadow`}>
            <stop offset="0" stopColor="#475574" stopOpacity=".3" />
            <stop offset="1" stopColor="#475574" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="43" cy="87" rx="21" ry="4" fill={fill('shadow')} />
        <g className="startup-chat-mascot__body">
          <g fill={fill('shell')} stroke="#78869f" strokeWidth="1.2" strokeLinejoin="round">
            <path
              className={`startup-chat-mascot__arm${waving ? ' is-waving' : ''}`}
              d="M28 59c-5-4-13-8-16-5-3 4 4 11 15 12z"
            />
            <path d="M29 57c5-5 23-5 28 0 4 5 3 13-1 19-4 6-9 8-14 8s-11-3-14-9c-3-5-3-13 1-18Z" />
            <path d="M55 59c5-3 11 4 13 10 3 8-2 11-7 5-4-5-7-11-6-15Z" />
          </g>
          <path
            d="M31 66c0-2 2-3 4-3h10c3 0 4 1 5 4l2 4c-5 5-15 6-21 1Z"
            fill="#f8fbff"
            stroke="#c2cde0"
          />
          <path d="M42 19V8" stroke="#58839a" strokeWidth="2.1" />
          <circle
            className="startup-chat-mascot__antenna"
            cx="42"
            cy="7"
            r="9"
            fill={fill('cyan')}
          />
          <circle cx="42" cy="7" r="3.3" fill="#82f1ff" stroke="#378aa2" strokeWidth="1.1" />
          <circle cx="41" cy="6" r="1" fill="#efffff" />
          <g fill="#7c3aed" stroke="#594a92" strokeWidth="1.25">
            <ellipse cx="14" cy="40" rx="5.1" ry="8.8" />
            <ellipse cx="70" cy="40" rx="5.1" ry="8.8" />
          </g>
          <ellipse cx="71.5" cy="39.5" rx="2.2" ry="6.2" fill="#c4a7ff" />
          <path
            d="M13 37c1-13 13-21 29-21s28 8 29 21c2 15-7 24-24 25H36C19 62 11 52 13 37Z"
            fill={fill('shell')}
            stroke="#78869f"
            strokeWidth="1.45"
          />
          <path d="M27 20c-1 3-2 6-2 10m33-10c2 3 3 6 3 10" fill="none" stroke="#bdc9dc" />
          <path
            d="M21 36c3-5 9-7 21-7s19 2 22 7c2 4 2 9 0 13-3 6-10 8-22 8s-19-2-22-8c-2-4-1-10 1-13Z"
            fill={fill('visor')}
            stroke="#273249"
            strokeWidth="1.2"
          />
          <path d="M23 41c2-6 7-8 15-9-6 2-11 6-14 11Z" fill="#fff" opacity=".23" />
          <ellipse cx="25.5" cy="47" rx="5.6" ry="3.8" fill={fill('cheek')} />
          <ellipse cx="59" cy="47" rx="5.6" ry="3.8" fill={fill('cheek')} />
          <g className="startup-chat-mascot__eyes">
            <ellipse cx="32" cy="42" rx="7.5" ry="8.5" fill={fill('cyan')} />
            <ellipse cx="52" cy="42" rx="7.5" ry="8.5" fill={fill('cyan')} />
            <rect x="29" y="37" width="6" height="10" rx="3" fill="#91f6ff" />
            <rect x="49" y="37" width="6" height="10" rx="3" fill="#91f6ff" />
            <circle cx="31" cy="39.3" r="1" fill="#fff" />
            <circle cx="51" cy="39.3" r="1" fill="#fff" />
          </g>
          <path d="m57 34 .9 1.7 1.8.8-1.8.8-.9 1.7-.8-1.7-1.7-.8 1.7-.8z" fill="#deffff" />
        </g>
      </svg>
    </span>
  );
}
