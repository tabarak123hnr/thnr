import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

function getScrollTarget(): HTMLElement {
  return (
    document.querySelector<HTMLElement>("[data-page-scroll]") ??
    document.documentElement
  );
}

export function ScrollControls() {
  const { pathname } = useLocation();
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  useEffect(() => {
    if (pathname !== "/menu") return;

    const target = getScrollTarget();
    const updateScrollState = () => {
      const maxScroll = target.scrollHeight - target.clientHeight;
      setCanScrollUp(target.scrollTop > 1);
      setCanScrollDown(target.scrollTop < maxScroll - 1);
    };
    const resizeObserver = new ResizeObserver(updateScrollState);
    const mutationObserver = new MutationObserver(updateScrollState);

    target.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    resizeObserver.observe(target);
    if (target.firstElementChild) {
      resizeObserver.observe(target.firstElementChild);
    }
    mutationObserver.observe(target, { childList: true, subtree: true });
    updateScrollState();

    return () => {
      target.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [pathname]);

  if (pathname !== "/menu") return null;

  function scrollPage(direction: -1 | 1) {
    const target = getScrollTarget();
    const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight);
    target.scrollTo({
      top: Math.min(
        maxScroll,
        Math.max(0, target.scrollTop + direction * Math.max(240, target.clientHeight * 0.75)),
      ),
      behavior: "smooth",
    });
  }

  return (
    <div className="fixed right-4 top-1/2 z-40 flex -translate-y-1/2 flex-col gap-2 max-sm:bottom-5 max-sm:right-3 max-sm:top-auto max-sm:translate-y-0">
      <button
        type="button"
        aria-label="Scroll up"
        title="Scroll up"
        disabled={!canScrollUp}
        onClick={() => scrollPage(-1)}
        className="surface flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-muted transition hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-muted"
      >
        <ChevronUp aria-hidden="true" className="h-5 w-5" />
      </button>
      <button
        type="button"
        aria-label="Scroll down"
        title="Scroll down"
        disabled={!canScrollDown}
        onClick={() => scrollPage(1)}
        className="surface flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-muted transition hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-muted"
      >
        <ChevronDown aria-hidden="true" className="h-5 w-5" />
      </button>
    </div>
  );
}
