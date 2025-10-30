import { initNativeHostListener } from './native-host';
import {
  initSemanticSimilarityListener,
  initializeSemanticEngineIfCached,
} from './semantic-similarity';
import { initStorageManagerListener } from './storage-manager';
import { cleanupModelCache } from '@/utils/semantic-similarity-engine';

const KEEP_ALIVE_ALARM = 'keepAlive';

/**
 * Background script entry point
 * Initializes all background services and listeners
 */

export default defineBackground(() => {
  // Initialize core services
  initNativeHostListener();
  initSemanticSimilarityListener();
  initStorageManagerListener();

  // Conditionally initialize semantic similarity engine if model cache exists
  initializeSemanticEngineIfCached()
    .then((initialized) => {
      if (initialized) {
        console.log('Background: Semantic similarity engine initialized from cache');
      } else {
        console.log(
          'Background: Semantic similarity engine initialization skipped (no cache found)',
        );
      }
    })
    .catch((error) => {
      console.warn('Background: Failed to conditionally initialize semantic engine:', error);
    });

  // Initial cleanup on startup
  cleanupModelCache().catch((error) => {
    console.warn('Background: Initial cache cleanup failed:', error);
  });

  // 알람 생성 (1분 미만 간격, 예: 30초)
  chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 0.5 });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === KEEP_ALIVE_ALARM) {
      console.log('[KeepAlive] Alarm triggered.');
      // 필요하다면 여기서 WebSocket 연결 상태 확인 및 재연결 시도
      // webSocketBridge.connect(); // native-host.ts의 인스턴스를 가져와야 함
    }
  });

  chrome.action.onClicked.addListener((tab) => {
    // 현재 창(window)에서 사이드 패널을 엽니다.
    // tab.windowId를 사용해야 해당 창에서 열립니다.
    if (tab.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });
});
