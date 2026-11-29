"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Shows a standalone HTML report in an iframe that grows to the report's full height,
 * so the page scrolls as one document. Same origin, so the theme is passed straight in.
 */
export default function ReportFrame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  // ?inzerat=<id> (home page lookup) goes on to the report, which then shows only that ad in its ranking
  // (decided in the browser before the frame loads, so a big report is not loaded twice)
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  useEffect(() => {
    const ad = new URLSearchParams(window.location.search).get("inzerat");
    setFrameSrc(ad ? `${src}?inzerat=${encodeURIComponent(ad)}` : src);
  }, [src]);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;

    const applyTheme = () => {
      const doc = frame.contentDocument;
      // the site is light only (OverAuto design), so the report is too
      if (doc) doc.documentElement.dataset.theme = "light";
    };
    const fit = () => {
      const doc = frame.contentDocument;
      if (doc?.body) frame.style.height = `${doc.documentElement.scrollHeight}px`;
    };
    const onLoad = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      applyTheme();
      // the report's own theme button is replaced by the one in the top bar
      doc.getElementById("themeBtn")?.remove();
      // the viewer shows the photo above the frame, so the report's own photo header goes
      doc.querySelector(".fv-hero")?.remove();
      // links to ads open in a new tab, not inside the frame
      doc.querySelectorAll("a[href^='http']").forEach((a) => a.setAttribute("target", "_blank"));
      fit();
      // looked-up ad: scroll the page to the ranking that now shows it
      if (new URLSearchParams(frame.contentWindow?.location.search ?? "").get("inzerat")) {
        const target = doc.getElementById("filtre") ?? doc.getElementById("tbl");
        if (target) setTimeout(() => window.scrollTo({ top: frame.getBoundingClientRect().top + window.scrollY + target.getBoundingClientRect().top - 90, behavior: "smooth" }), 150);
      }
      observer?.disconnect();
      observer = new ResizeObserver(fit);
      observer.observe(doc.body);
    };

    frame.addEventListener("load", onLoad);
    // don't wait for "load" (fonts, analytics, consent scripts – seconds on a phone): fit the frame as soon as the
    // report's HTML is parsed, otherwise it stays at its default height and the page looks stuck until it loads
    let done = "";
    const early = window.setInterval(() => {
      const doc = frame.contentDocument;
      if (!doc || doc.URL === "about:blank" || doc.readyState === "loading" || done === doc.URL) return;
      done = doc.URL;
      onLoad();
    }, 100);
    const stopEarly = window.setTimeout(() => window.clearInterval(early), 30000);
    if (frame.contentDocument?.readyState === "complete") onLoad();
    window.addEventListener("themechange", applyTheme);
    return () => {
      frame.removeEventListener("load", onLoad);
      window.clearInterval(early);
      window.clearTimeout(stopEarly);
      window.removeEventListener("themechange", applyTheme);
      observer?.disconnect();
    };
  }, [frameSrc]);

  if (!frameSrc) return <div className="report-frame" aria-busy="true" />;
  return <iframe ref={ref} src={frameSrc} title={title} className="report-frame" />;
}
