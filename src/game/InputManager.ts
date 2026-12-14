import { InputAction } from '../types/game';

export interface InputContext {
  isGameplayActive: () => boolean;
  isModalOpen: () => boolean;
  onCloseModal: () => void;
}

export class InputManager {
  private targetEl: HTMLElement | null = null;
  private onAction: (action: InputAction) => void;
  private context: InputContext | null = null;
  private sensitivity = 1.0;

  private activeTouchId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchHandled = false;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: (e: TouchEvent) => void;

  constructor(onAction: (action: InputAction) => void, context?: InputContext) {
    this.onAction = onAction;
    this.context = context ?? null;

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);
  }

  public setContext(context: InputContext): void {
    this.context = context;
  }

  public attach(element: HTMLElement): void {
    this.detach();
    this.targetEl = element;
    window.addEventListener('keydown', this.boundKeyDown);
    element.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    element.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    element.addEventListener('touchend', this.boundTouchEnd, { passive: false });
    element.addEventListener('touchcancel', this.boundTouchEnd, { passive: false });
  }

  public setSensitivity(sensitivity: number): void {
    this.sensitivity = Math.min(1.5, Math.max(0.5, sensitivity));
  }

  public trigger(action: InputAction): void {
    this.onAction(action);
  }

  private isFormControlTarget(target: EventTarget | null): boolean {
    if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
      return false;
    }
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;

    const code = e.code;

    // If a modal (Settings / How to Play) is open, Escape closes the modal instead of toggling game pause
    if (this.context?.isModalOpen()) {
      if (code === 'Escape') {
        e.preventDefault();
        this.context.onCloseModal();
      }
      return;
    }

    // Never hijack Arrow keys or Space while interacting with form controls (e.g. range slider)
    if (this.isFormControlTarget(e.target)) {
      if (code === 'Escape') {
        e.preventDefault();
        this.onAction('pause');
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      this.onAction('pause');
      return;
    }

    // Only consume movement/jump/slide keys while actively playing so keyboard focus on menu buttons remains accessible
    const gameplayActive = this.context ? this.context.isGameplayActive() : true;
    if (!gameplayActive) return;

    if (code === 'ArrowLeft' || code === 'KeyA') {
      e.preventDefault();
      this.onAction('left');
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      e.preventDefault();
      this.onAction('right');
    } else if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
      e.preventDefault();
      this.onAction('jump');
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      e.preventDefault();
      this.onAction('slide');
    }
  }

  private handleTouchStart(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    e.preventDefault();
    if (this.activeTouchId !== null) return;
    const touch = e.changedTouches[0] ?? e.touches[0];
    this.activeTouchId = touch.identifier;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchHandled = false;
  }

  private handleTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (this.touchHandled || this.activeTouchId === null) return;

    let tracked: Touch | null = null;
    for (let i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === this.activeTouchId) {
        tracked = e.touches[i];
        break;
      }
    }
    if (!tracked) return;

    const dx = tracked.clientX - this.touchStartX;
    const dy = tracked.clientY - this.touchStartY;
    const threshold = 34 / this.sensitivity;

    if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
      this.touchHandled = true;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.onAction(dx < 0 ? 'left' : 'right');
      } else {
        this.onAction(dy < 0 ? 'jump' : 'slide');
      }
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    e.preventDefault();
    if (this.activeTouchId === null) {
      this.touchHandled = false;
      return;
    }
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.activeTouchId) {
        this.activeTouchId = null;
        this.touchHandled = false;
        break;
      }
    }
  }

  public detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    if (this.targetEl) {
      this.targetEl.removeEventListener('touchstart', this.boundTouchStart);
      this.targetEl.removeEventListener('touchmove', this.boundTouchMove);
      this.targetEl.removeEventListener('touchend', this.boundTouchEnd);
      this.targetEl.removeEventListener('touchcancel', this.boundTouchEnd);
      this.targetEl = null;
    }
    this.activeTouchId = null;
    this.touchHandled = false;
  }
}
