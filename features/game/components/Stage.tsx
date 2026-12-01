"use client";

import { useEffect, useRef, useState, type Dispatch } from "react";
import {
  checkMove,
  gameReducer,
  type GameAction,
  type GameState,
  type TowerIndex,
} from "../engine";
import { HanoiScene, type SceneSnapshot } from "../scene/HanoiScene";
import { isWebGLAvailable } from "../scene/webgl";
import { FlatStage } from "./FlatStage";

interface StageProps {
  readonly state: GameState;
  readonly dispatch: Dispatch<GameAction>;
}

const DRAG_THRESHOLD_PX = 10;

function snapshot(s: GameState): SceneSnapshot {
  return {
    diskCount: s.diskCount,
    towers: s.towers,
    selected: s.selected,
    epoch: s.epoch,
    completed: s.completed,
  };
}

/**
 * Hosts the WebGL scene and translates pointer gestures into engine actions.
 * Falls back to a DOM board if WebGL is missing or fails to initialise.
 * Only ever rendered client-side (after hydration), so probing is safe.
 */
export function Stage({ state, dispatch }: StageProps) {
  const [webgl, setWebgl] = useState<boolean>(() => isWebGLAvailable());
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HanoiScene | null>(null);
  const stateRef = useRef(state);

  // Create the scene once; wire pointer input to it.
  useEffect(() => {
    const container = containerRef.current;
    if (!webgl || !container) return;

    let scene: HanoiScene;
    try {
      scene = new HanoiScene(container);
    } catch {
      setTimeout(() => setWebgl(false), 0);
      return;
    }
    sceneRef.current = scene;
    scene.setState(snapshot(stateRef.current));

    const canvas = scene.canvas;
    // The reducer is pure, so mirror it synchronously: gestures landing within
    // one frame of each other still see up-to-date state (re-synced on render).
    const send = (action: GameAction) => {
      stateRef.current = gameReducer(stateRef.current, action);
      dispatch(action);
    };
    interface Gesture {
      id: number;
      x: number;
      y: number;
      tower: TowerIndex;
      grabbed: boolean;
      hadSelection: boolean;
      dragging: boolean;
    }
    let gesture: Gesture | null = null;

    const updateHover = (tower: TowerIndex) => {
      const s = stateRef.current;
      if (s.selected === null || s.selected === tower) {
        scene.setHover(null);
        return;
      }
      const ok = checkMove(s.towers, s.selected, tower).ok;
      scene.setHover(tower, ok ? "legal" : "illegal");
    };

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      const s = stateRef.current;
      if (s.completed) return;
      const tower = scene.towerAt(e.clientX);
      const hadSelection = s.selected !== null;
      const grabbed = !hadSelection && s.towers[tower].length > 0;
      gesture = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        tower,
        grabbed,
        hadSelection,
        dragging: false,
      };
      canvas.setPointerCapture(e.pointerId);
      if (grabbed) send({ type: "grab", tower });
    };

    const onMove = (e: PointerEvent) => {
      const tower = scene.towerAt(e.clientX);
      if (gesture && gesture.id === e.pointerId) {
        if (
          !gesture.dragging &&
          (gesture.grabbed || gesture.hadSelection) &&
          Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) >
            DRAG_THRESHOLD_PX
        ) {
          gesture.dragging = true;
        }
        if (gesture.dragging) {
          // Not yet re-rendered after a fresh grab? The scene just ignores it.
          scene.dragTo(e.clientX, e.clientY);
          if (gesture.grabbed || gesture.hadSelection) {
            const from = stateRef.current.selected ?? gesture.tower;
            if (from === tower) scene.setHover(null);
            else {
              const ok = checkMove(stateRef.current.towers, from, tower).ok;
              scene.setHover(tower, ok ? "legal" : "illegal");
            }
          }
        }
      } else if (e.pointerType === "mouse") {
        updateHover(tower);
      }
    };

    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const g = gesture;
      gesture = null;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      scene.endDrag();
      scene.setHover(null);
      if (cancelled) {
        if (g.grabbed && g.dragging) {
          send({ type: "release", tower: g.tower, grabbed: false });
        }
        return;
      }
      const tower = scene.towerAt(e.clientX);
      if (g.grabbed) {
        // A quick tap keeps the disk lifted; a drag back home puts it down.
        send({ type: "release", tower, grabbed: !g.dragging });
      } else if (g.hadSelection) {
        send({ type: "release", tower, grabbed: false });
      }
    };

    const onUp = (e: PointerEvent) => finish(e, false);
    const onCancel = (e: PointerEvent) => finish(e, true);
    const onLeave = () => {
      if (!gesture) scene.setHover(null);
    };
    const onContext = (e: Event) => e.preventDefault();

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("contextmenu", onContext);

    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("contextmenu", onContext);
      sceneRef.current = null;
      scene.dispose();
    };
  }, [webgl, dispatch]);

  // Push state into the scene; fire rejection feedback exactly once per nonce.
  const lastNonce = useRef(0);
  useEffect(() => {
    stateRef.current = state;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setState(snapshot(state));
    if (state.rejection && state.rejection.nonce !== lastNonce.current) {
      lastNonce.current = state.rejection.nonce;
      scene.reject(state.rejection.tower);
    }
  }, [state]);

  if (!webgl) {
    return (
      <FlatStage
        state={state}
        onTower={(tower) => dispatch({ type: "tap", tower })}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none"
      data-testid="stage"
    />
  );
}
