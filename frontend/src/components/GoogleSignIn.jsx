// GIS script Google ki sign-in UI render karta hai. Callback ka credential
// API verify karti hai. Script load failure par password flow available rehta hai.
import { useEffect, useRef, useState } from 'react';

const scriptUrl = 'https://accounts.google.com/gsi/client';
let loader;

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = scriptUrl;
      script.async = true;
      script.onload = () => resolve(window.google.accounts.id);
      script.onerror = () => {
        script.remove();
        reject(new Error('Google script unavailable'));
      };
      document.head.append(script);
    }).catch((error) => {
      loader = null;
      throw error;
    });
  }
  return loader;
}

export function GoogleSignIn({ clientId, onCredential, busy }) {
  const element = useRef(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    let observer;
    const target = element.current;
    loadGoogle()
      .then((gis) => {
        if (!active) return;
        gis.initialize({
          client_id: clientId,
          callback: ({ credential }) => onCredential(credential),
        });
        let buttonWidth;
        observer = new ResizeObserver(([entry]) => {
          const width = Math.min(280, Math.floor(entry.contentRect.width));
          if (!width || width === buttonWidth) return;
          buttonWidth = width;
          target.replaceChildren();
          gis.renderButton(target, {
            theme: 'outline',
            size: 'large',
            text: 'continue_with',
            width,
          });
        });
        observer.observe(target);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    return () => {
      active = false;
      observer?.disconnect();
      target.replaceChildren();
    };
  }, [clientId, onCredential]);

  if (!clientId) return null;
  return (
    <fieldset disabled={busy} inert={busy} className="grid min-w-0 justify-items-center">
      <div ref={element} className="flex w-full min-w-0 justify-center" />
      {unavailable && (
        <p role="status" className="text-sm text-muted-foreground">
          Google sign-in is currently unavailable.
        </p>
      )}
    </fieldset>
  );
}
