import { useState, useEffect, useRef, useCallback } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { AddTradeForm } from './AddTradeForm';

export function Layout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isAddTradeOpen, setIsAddTradeOpen] = useState(false);
  const location = useLocation();

  const activeTab = location.pathname === '/' 
    ? 'Executions' 
    : location.pathname.substring(1).charAt(0).toUpperCase() + location.pathname.substring(2);

  // ─── AddTradeForm: Back Button Integration ───
  // When AddTradeForm opens, push a history entry.
  // When back is pressed, close it without navigating away.
  const isAddTradeOpenRef = useRef(isAddTradeOpen);
  isAddTradeOpenRef.current = isAddTradeOpen;

  useEffect(() => {
    if (isAddTradeOpen) {
      window.history.pushState({ addTradeOpen: true }, '');
    }
  }, [isAddTradeOpen]);

  useEffect(() => {
    const handlePopState = () => {
      if (isAddTradeOpenRef.current) {
        setIsAddTradeOpen(false);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []); // Empty deps — stable listener, uses ref for current state

  // ─── Mobile Edge-Swipe Gesture ───
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    const touch = e.touches[0];
    // Only activate if starting within 30px of left edge
    if (touch.clientX < 30) {
      touchStartX.current = touch.clientX;
      touchStartY.current = touch.clientY;
    } else {
      touchStartX.current = null;
      touchStartY.current = null;
    }
  }, []);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;

    const touch = e.touches[0];
    const deltaX = touch.clientX - touchStartX.current;
    const deltaY = Math.abs(touch.clientY - touchStartY.current);

    // Must be a horizontal swipe (deltaX > deltaY) and far enough (60px)
    if (deltaX > 60 && deltaX > deltaY * 1.5) {
      setIsSidebarOpen(true);
      touchStartX.current = null;
      touchStartY.current = null;
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    touchStartX.current = null;
    touchStartY.current = null;
  }, []);

  useEffect(() => {
    // { passive: true } tells browser we won't call preventDefault,
    // so it doesn't block the main thread waiting for our handler
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

  return (
    <div className="min-h-screen flex bg-chrome-950 text-white font-body selection:bg-white/20 selection:text-white">
      
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        
        <header className="h-20 border-b border-white/5 glass z-10 flex items-center justify-between px-6 lg:px-10 shrink-0">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden p-2 -ml-2 text-chrome-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="font-header text-xl lg:text-2xl font-semibold tracking-tight">
              {activeTab}
            </h2>
          </div>

          <div className="flex items-center gap-4 lg:gap-6">
            <div className="hidden lg:block text-right">
              <p className="text-xs text-chrome-400 font-data tracking-tighter">Workspace</p>
              <p className="text-sm font-medium truncate max-w-[200px]">Local journal</p>
            </div>
            
            <button 
              onClick={() => setIsAddTradeOpen(true)}
              className="flex items-center gap-2 bg-white text-chrome-950 hover:bg-chrome-400 transition-colors px-4 py-2 lg:px-5 lg:py-2.5 rounded-xl font-medium shadow-[0_0_20px_rgba(255,255,255,0.1)]"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Log Execution</span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-8 scrollbar-hide">
           <Outlet />
        </div>

      </main>
      
      <AddTradeForm 
        isOpen={isAddTradeOpen} 
        onClose={() => setIsAddTradeOpen(false)} 
      />
    </div>
  );
}
