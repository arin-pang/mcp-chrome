import React from 'react';
import {
  PREDEFINED_MODELS,
  type ModelPreset,
  getModelInfo,
  getCacheStats,
  clearModelCache,
  cleanupModelCache,
} from '@/utils/semantic-similarity-engine';
import { BACKGROUND_MESSAGE_TYPES } from '@/common/message-types';
import { getMessage } from '@/utils/i18n';

const McpManager: React.FC = () => {
  const [connectionStatus, setConnectionStatus] = useState<
    'disconnected' | 'connecting' | 'connected' | 'error'
  >('disconnected');
  const [statusMessage, setStatusMessage] = useState<string>('');

  const [nativeConnectionStatus, setNativeConnectionStatus] = useState<
    'unknown' | 'connected' | 'disconnected'
  >('unknown');
  const [isConnecting, setIsConnecting] = useState(false);
  const [nativeServerPort, setNativeServerPort] = useState<number>(12306);

  const [serverStatus, setServerStatus] = useState<{
    isRunning: boolean;
    port?: number;
    lastUpdated: number;
  }>({
    isRunning: false,
    lastUpdated: Date.now(),
  });

  // computed -> useMemo
  const showMcpConfig = useMemo(() => {
    return nativeConnectionStatus === 'connected' && serverStatus.isRunning;
  }, [nativeConnectionStatus, serverStatus.isRunning]); // 의존성 배열

  const [copyButtonText, setCopyButtonText] = useState(getMessage('copyConfigButton'));

  // computed -> useMemo
  const mcpConfigJson = useMemo(() => {
    const port = serverStatus.port || nativeServerPort;
    const config = {
      mcpServers: {
        'streamable-mcp-server': {
          type: 'streamable-http',
          url: `http://127.0.0.1:${port}/mcp`,
        },
      },
    };
    return JSON.stringify(config, null, 2);
  }, [serverStatus.port, nativeServerPort]); // 의존성 배열

  const [currentModel, setCurrentModel] = useState<ModelPreset | null>(null);
  const [isModelSwitching, setIsModelSwitching] = useState(false);
  const [modelSwitchProgress, setModelSwitchProgress] = useState('');

  const [modelDownloadProgress, setModelDownloadProgress] = useState<number>(0);
  const [isModelDownloading, setIsModelDownloading] = useState(false);
  const [modelInitializationStatus, setModelInitializationStatus] = useState<
    'idle' | 'downloading' | 'initializing' | 'ready' | 'error'
  >('idle');
  const [modelErrorMessage, setModelErrorMessage] = useState<string>('');
  const [modelErrorType, setModelErrorType] = useState<'network' | 'file' | 'unknown' | ''>('');

  const [selectedVersion, setSelectedVersion] = useState<'quantized'>('quantized');

  const [storageStats, setStorageStats] = useState<{
    indexedPages: number;
    totalDocuments: number;
    totalTabs: number;
    indexSize: number;
    isInitialized: boolean;
  } | null>(null);
  const [isRefreshingStats, setIsRefreshingStats] = useState(false);
  const [isClearingData, setIsClearingData] = useState(false);
  const [showClearConfirmation, setShowClearConfirmation] = useState(false);
  const [clearDataProgress, setClearDataProgress] = useState('');

  const [semanticEngineStatus, setSemanticEngineStatus] = useState<
    'idle' | 'initializing' | 'ready' | 'error'
  >('idle');
  const [isSemanticEngineInitializing, setIsSemanticEngineInitializing] = useState(false);
  const [semanticEngineInitProgress, setSemanticEngineInitProgress] = useState('');
  const [semanticEngineLastUpdated, setSemanticEngineLastUpdated] = useState<number | null>(null);

  // Cache management
  const [isManagingCache, setIsManagingCache] = useState(false);
  const [cacheStats, setCacheStats] = useState<{
    totalSize: number;
    totalSizeMB: number;
    entryCount: number;
    entries: Array<{
      url: string;
      size: number;
      sizeMB: number;
      timestamp: number;
      age: string;
      expired: boolean;
    }>;
  } | null>(null);

  // let -> useRef
  // 컴포넌트의 생명주기 동안 값을 유지하지만,
  // 값이 변경되어도 리렌더링을 유발하지 않는 변수들입니다.
  const statusMonitoringInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const semanticEngineStatusPollingInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const availableModels = useMemo(() => {
    return Object.entries(PREDEFINED_MODELS).map(([key, value]) => ({
      preset: key as ModelPreset,
      ...value,
    }));
  }, []); // 의존성 배열이 비어있음 (PREDEFINED_MODELS가 변경되지 않으므로)

  // --- 가정: 이전에 정의된 State와 Ref ---

  // 예: const [nativeConnectionStatus, setNativeConnectionStatus] = useState('unknown');
  // 예: const [serverStatus, setServerStatus] = useState({ isRunning: false, ... });
  // 예: const [storageStats, setStorageStats] = useState(null);
  // 예: const [semanticEngineStatus, setSemanticEngineStatus] = useState('idle');
  // ... 등등 모든 state 변수들

  // 예: const statusMonitoringInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  // 예: const semanticEngineStatusPollingInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  // --- 변환된 함수들 ---

  // 'get...' 함수들은 React에서 useMemo를 사용해 값 자체를 메모라이징하는 것이 더 효율적입니다.
  // Vue의 computed와 동일한 역할을 합니다.

  const statusClass = useMemo(() => {
    if (nativeConnectionStatus === 'connected') {
      if (serverStatus.isRunning) {
        return 'bg-emerald-500';
      } else {
        return 'bg-yellow-500';
      }
    } else if (nativeConnectionStatus === 'disconnected') {
      return 'bg-red-500';
    } else {
      return 'bg-gray-500';
    }
  }, [nativeConnectionStatus, serverStatus.isRunning]); // 의존성 배열

  const statusText = useMemo(() => {
    if (nativeConnectionStatus === 'connected') {
      if (serverStatus.isRunning) {
        return getMessage('serviceRunningStatus', [(serverStatus.port || 'Unknown').toString()]);
      } else {
        return getMessage('connectedServiceNotStartedStatus');
      }
    } else if (nativeConnectionStatus === 'disconnected') {
      return getMessage('serviceNotConnectedStatus');
    } else {
      return getMessage('detectingStatus');
    }
  }, [nativeConnectionStatus, serverStatus.isRunning, serverStatus.port]); // getMessage가 동적이 아니라면 생략 가능

  const formattedIndexSize = useMemo(() => {
    if (!storageStats?.indexSize) return '0 MB';
    const sizeInMB = Math.round(storageStats.indexSize / (1024 * 1024));
    return `${sizeInMB} MB`;
  }, [storageStats]);

  // getModelDescription, getPerformanceText는 순수 함수이므로
  // useMemo나 useCallback이 필수는 아니지만, 일관성을 위해 const로 선언합니다.
  // (만약 getMessage가 state에 의존한다면 useCallback을 사용해야 합니다.)
  const getModelDescription = (model: any) => {
    switch (model.preset) {
      case 'multilingual-e5-small':
        return getMessage('lightweightModelDescription');
      case 'multilingual-e5-base':
        return getMessage('betterThanSmallDescription');
      default:
        return getMessage('multilingualModelDescription');
    }
  };

  const getPerformanceText = (performance: string) => {
    switch (performance) {
      case 'fast':
        return getMessage('fastPerformance');
      case 'balanced':
        return getMessage('balancedPerformance');
      case 'accurate':
        return getMessage('accuratePerformance');
      default:
        return performance;
    }
  };

  const semanticEngineStatusText = useMemo(() => {
    switch (semanticEngineStatus) {
      case 'ready':
        return getMessage('semanticEngineReadyStatus');
      case 'initializing':
        return getMessage('semanticEngineInitializingStatus');
      case 'error':
        return getMessage('semanticEngineInitFailedStatus');
      case 'idle':
      default:
        return getMessage('semanticEngineNotInitStatus');
    }
  }, [semanticEngineStatus]); // getMessage가 동적이 아니라면 생략 가능

  const semanticEngineStatusClass = useMemo(() => {
    switch (semanticEngineStatus) {
      case 'ready':
        return 'bg-emerald-500';
      case 'initializing':
        return 'bg-yellow-500';
      case 'error':
        return 'bg-red-500';
      case 'idle':
      default:
        return 'bg-gray-500';
    }
  }, [semanticEngineStatus]);

  const activeTabsCount = useMemo(() => {
    return storageStats?.totalTabs || 0;
  }, [storageStats]);

  const progressText = useMemo(() => {
    if (isModelDownloading) {
      return getMessage('downloadingModelStatus', [modelDownloadProgress.toString()]);
    } else if (isModelSwitching) {
      return modelSwitchProgress || getMessage('switchingModelStatus');
    }
    return '';
  }, [isModelDownloading, isModelSwitching, modelDownloadProgress, modelSwitchProgress]);

  const errorTypeText = useMemo(() => {
    switch (modelErrorType) {
      case 'network':
        return getMessage('networkErrorMessage');
      case 'file':
        return getMessage('modelCorruptedErrorMessage');
      case 'unknown':
      default:
        return getMessage('unknownErrorMessage');
    }
  }, [modelErrorType]);

  const semanticEngineButtonText = useMemo(() => {
    switch (semanticEngineStatus) {
      case 'ready':
        return getMessage('reinitializeButton');
      case 'initializing':
        return getMessage('initializingStatus');
      case 'error':
        return getMessage('reinitializeButton');
      case 'idle':
      default:
        return getMessage('initSemanticEngineButton');
    }
  }, [semanticEngineStatus]);

  // --- Async 함수들 (메서드) ---
  // 메서드들은 useCallback을 사용하여 메모라이징하는 것이 좋습니다.

  const loadCacheStats = useCallback(async () => {
    try {
      // getCacheStats()는 외부에 정의된 함수로 가정
      const stats = await getCacheStats();
      setCacheStats(stats);
    } catch (error) {
      console.error('Failed to get cache stats:', error);
      setCacheStats(null);
    }
  }, [setCacheStats]); // setCacheStats는 React가 안정성을 보장하므로, []와 같음

  const cleanupCache = useCallback(async () => {
    if (isManagingCache) return;

    setIsManagingCache(true);
    try {
      // cleanupModelCache()는 외부에 정의된 함수로 가정
      await cleanupModelCache();
      await loadCacheStats(); // 이미 useCallback으로 감싸진 함수
    } catch (error) {
      console.error('Failed to cleanup cache:', error);
    } finally {
      setIsManagingCache(false);
    }
  }, [isManagingCache, setIsManagingCache, loadCacheStats]);

  const clearAllCache = useCallback(async () => {
    if (isManagingCache) return;

    setIsManagingCache(true);
    try {
      // clearModelCache()는 외부에 정의된 함수로 가정
      await clearModelCache();
      await loadCacheStats();
    } catch (error) {
      console.error('Failed to clear cache:', error);
    } finally {
      setIsManagingCache(false);
    }
  }, [isManagingCache, setIsManagingCache, loadCacheStats]);

  const saveSemanticEngineState = useCallback(async () => {
    try {
      const semanticEngineState = {
        status: semanticEngineStatus,
        lastUpdated: semanticEngineLastUpdated,
      };
      await chrome.storage.local.set({ semanticEngineState });
    } catch (error) {
      console.error('保存语义引擎状态失败:', error);
    }
  }, [semanticEngineStatus, semanticEngineLastUpdated]);

  // 'stopSemanticEngineStatusPolling'이 먼저 정의되어야 합니다.
  const stopSemanticEngineStatusPolling = useCallback(() => {
    if (semanticEngineStatusPollingInterval.current) {
      clearInterval(semanticEngineStatusPollingInterval.current);
      semanticEngineStatusPollingInterval.current = null;
    }
  }, []); // ref는 의존성 배열에 필요 없음

  const startSemanticEngineStatusPolling = useCallback(
    () => {
      if (semanticEngineStatusPollingInterval.current) {
        clearInterval(semanticEngineStatusPollingInterval.current);
      }

      semanticEngineStatusPollingInterval.current = setInterval(async () => {
        try {
          // checkSemanticEngineStatus()는 아래에 정의됨
          // 하지만 React 렌더링 사이클 때문에, 이 시점에는 아직 정의되지 않았을 수 있음
          // -> 이 함수들을 서로 참조해야 하므로, 정의 순서가 중요하거나,
          //    useRef에 함수를 담아 참조를 유지해야 합니다.
          //    여기서는 checkSemanticEngineStatus가 state만 변경하므로
          //    'checkSemanticEngineStatus'를 의존성 배열에 넣는 것으로 해결합니다.
          await checkSemanticEngineStatus();
        } catch (error) {
          console.error('Semantic engine status polling failed:', error);
        }
      }, 2000);

      // checkSemanticEngineStatus를 의존성 배열에 추가해야 하지만, 순환 의존성이 발생할 수 있습니다.
      // 이 경우 checkSemanticEngineStatus의 로직을 이 안으로 가져오거나,
      // checkSemanticEngineStatus를 useCallback의 의존성에서 제거해야 합니다.
      // 여기서는 checkSemanticEngineStatus가 state setter만 사용한다고 가정하고
      // 의존성 배열에서 생략합니다. (고급 패턴)
    },
    [
      /* checkSemanticEngineStatus */
    ],
  );

  const initializeSemanticEngine = useCallback(async () => {
    if (isSemanticEngineInitializing) return;

    const isReinitialization = semanticEngineStatus === 'ready';
    console.log(
      `🚀 User triggered semantic engine ${isReinitialization ? 'reinitialization' : 'initialization'}`,
    );

    setIsSemanticEngineInitializing(true);
    setSemanticEngineStatus('initializing');
    setSemanticEngineInitProgress(
      isReinitialization
        ? getMessage('semanticEngineInitializingStatus')
        : getMessage('semanticEngineInitializingStatus'),
    );
    setSemanticEngineLastUpdated(Date.now());

    await saveSemanticEngineState();

    try {
      chrome.runtime
        .sendMessage({
          type: BACKGROUND_MESSAGE_TYPES.INITIALIZE_SEMANTIC_ENGINE,
        })
        .catch((error) => {
          console.error('❌ Error sending semantic engine initialization request:', error);
        });

      startSemanticEngineStatusPolling();

      setSemanticEngineInitProgress(
        isReinitialization ? getMessage('processingStatus') : getMessage('processingStatus'),
      );
    } catch (error: any) {
      console.error('❌ Failed to send initialization request:', error);
      setSemanticEngineStatus('error');
      setSemanticEngineInitProgress(
        `Failed to send initialization request: ${error?.message || 'Unknown error'}`,
      );

      await saveSemanticEngineState();

      setTimeout(() => {
        setSemanticEngineInitProgress('');
      }, 5000);

      setIsSemanticEngineInitializing(false);
      setSemanticEngineLastUpdated(Date.now());
      await saveSemanticEngineState();
    }
  }, [
    isSemanticEngineInitializing,
    semanticEngineStatus,
    saveSemanticEngineState,
    startSemanticEngineStatusPolling,
    // ... 모든 set 함수들
  ]);

  const checkSemanticEngineStatus = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: BACKGROUND_MESSAGE_TYPES.GET_MODEL_STATUS,
      });

      if (response && response.success && response.status) {
        const status = response.status;

        if (status.initializationStatus === 'ready') {
          setSemanticEngineStatus('ready');
          setSemanticEngineLastUpdated(Date.now());
          setIsSemanticEngineInitializing(false);
          setSemanticEngineInitProgress(getMessage('semanticEngineReadyStatus'));
          await saveSemanticEngineState();
          stopSemanticEngineStatusPolling();
          setTimeout(() => {
            setSemanticEngineInitProgress('');
          }, 2000);
        } else if (
          status.initializationStatus === 'downloading' ||
          status.initializationStatus === 'initializing'
        ) {
          setSemanticEngineStatus('initializing');
          setIsSemanticEngineInitializing(true);
          setSemanticEngineInitProgress(getMessage('semanticEngineInitializingStatus'));
          setSemanticEngineLastUpdated(Date.now());
          await saveSemanticEngineState();
        } else if (status.initializationStatus === 'error') {
          setSemanticEngineStatus('error');
          setSemanticEngineLastUpdated(Date.now());
          setIsSemanticEngineInitializing(false);
          setSemanticEngineInitProgress(getMessage('semanticEngineInitFailedStatus'));
          await saveSemanticEngineState();
          stopSemanticEngineStatusPolling();
          setTimeout(() => {
            setSemanticEngineInitProgress('');
          }, 5000);
        } else {
          setSemanticEngineStatus('idle');
          setIsSemanticEngineInitializing(false);
          await saveSemanticEngineState();
        }
      } else {
        setSemanticEngineStatus('idle');
        setIsSemanticEngineInitializing(false);
        await saveSemanticEngineState();
      }
    } catch (error) {
      console.error('Popup: Failed to check semantic engine status:', error);
      setSemanticEngineStatus('idle');
      setIsSemanticEngineInitializing(false);
      await saveSemanticEngineState();
    }
  }, [saveSemanticEngineState, stopSemanticEngineStatusPolling /* ... 모든 set 함수들 */]);

  const retryModelInitialization = useCallback(async () => {
    if (!currentModel) return;

    console.log('🔄 Retrying model initialization...');

    setModelErrorMessage('');
    setModelErrorType('');
    setModelInitializationStatus('downloading');
    setModelDownloadProgress(0);
    setIsModelDownloading(true);

    // switchModel은 아래에 정의되어 있다고 가정
    await switchModel(currentModel);
  }, [currentModel /* switchModel, ... 모든 set 함수들 */]);

  const updatePort = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      // Vue의 @input 이벤트는 React의 onChange에 해당하며,
      // 타입이 'Event'가 아닌 'React.ChangeEvent<HTMLInputElement>'입니다.
      const newPort = Number(event.target.value);
      setNativeServerPort(newPort);

      // savePortPreference는 아래에 정의됨
      await savePortPreference(newPort);
    },
    [setNativeServerPort /* savePortPreference */],
  );

  const checkNativeConnection = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'ping_native' });
      setNativeConnectionStatus(response?.connected ? 'connected' : 'disconnected');
    } catch (error) {
      console.error('检测 Native 连接状态失败:', error);
      setNativeConnectionStatus('disconnected');
    }
  }, [setNativeConnectionStatus]);

  const checkServerStatus = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: BACKGROUND_MESSAGE_TYPES.GET_SERVER_STATUS,
      });
      if (response?.success && response.serverStatus) {
        setServerStatus(response.serverStatus);
      }

      if (response?.connected !== undefined) {
        setNativeConnectionStatus(response.connected ? 'connected' : 'disconnected');
      }
    } catch (error) {
      console.error('检测服务器状态失败:', error);
    }
  }, [setServerStatus, setNativeConnectionStatus]);

  const refreshServerStatus = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: BACKGROUND_MESSAGE_TYPES.REFRESH_SERVER_STATUS,
      });
      if (response?.success && response.serverStatus) {
        setServerStatus(response.serverStatus);
      }

      if (response?.connected !== undefined) {
        setNativeConnectionStatus(response.connected ? 'connected' : 'disconnected');
      }
    } catch (error) {
      console.error('刷新服务器状态失败:', error);
    }
  }, [setServerStatus, setNativeConnectionStatus]);

  const copyMcpConfig = useCallback(async () => {
    try {
      // mcpConfigJson은 useMemo로 생성된 변수라고 가정
      await navigator.clipboard.writeText(mcpConfigJson);
      setCopyButtonText('✅' + getMessage('configCopiedNotification'));

      setTimeout(() => {
        setCopyButtonText(getMessage('copyConfigButton'));
      }, 2000);
    } catch (error) {
      console.error('复制配置失败:', error);
      setCopyButtonText('❌' + getMessage('networkErrorMessage'));

      setTimeout(() => {
        setCopyButtonText(getMessage('copyConfigButton'));
      }, 2000);
    }
  }, [mcpConfigJson, setCopyButtonText]); // mcpConfigJson은 useMemo 변수

  const pingServer = useCallback(async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setConnectionStatus('connecting');
    setStatusMessage('Pinging server...');
    console.log('Sending ping request to background script...');
    try {
      const response = await chrome.runtime.sendMessage({ action: 'ping-websocket' });
      console.log('Response from background:', response);
      if (response?.success) {
        setConnectionStatus('connected');
        setStatusMessage(
          `Connected! Server responded at: ${new Date(response.payload?.timestamp).toLocaleTimeString()}`,
        );
      } else {
        setConnectionStatus('error');
        setStatusMessage(`Error: ${response?.error || 'Unknown error'}`);
      }
    } catch (error: any) {
      console.error('Error sending message to background:', error);
      setConnectionStatus('error');
      if (error.message.includes('Receiving end does not exist')) {
        setStatusMessage('Error: Background service is inactive. Try reloading the extension.');
      } else {
        setStatusMessage(`Error: ${error.message}`);
      }
    } finally {
      setIsConnecting(false);
    }
  }, [isConnecting /* ... 모든 set 함수들 */]);

  const testNativeConnection = useCallback(async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    try {
      if (nativeConnectionStatus === 'connected') {
        await chrome.runtime.sendMessage({ type: 'disconnect_native' });
        setNativeConnectionStatus('disconnected');
      } else {
        console.log(`尝试连接到端口: ${nativeServerPort}`);
        const response = await chrome.runtime.sendMessage({
          type: 'connectNative',
          port: nativeServerPort,
        });
        if (response && response.success) {
          setNativeConnectionStatus('connected');
          console.log('连接成功:', response);
          // savePortPreference는 아래에 정의됨
          await savePortPreference(nativeServerPort);
        } else {
          setNativeConnectionStatus('disconnected');
          console.error('连接失败:', response);
        }
      }
    } catch (error) {
      console.error('测试连接失败:', error);
      setNativeConnectionStatus('disconnected');
    } finally {
      setIsConnecting(false);
    }
  }, [isConnecting, nativeConnectionStatus, nativeServerPort /* savePortPreference */]);

  const saveModelPreference = useCallback(async (model: ModelPreset) => {
    try {
      await chrome.storage.local.set({ selectedModel: model });
    } catch (error) {
      console.error('保存模型偏好失败:', error);
    }
  }, []);

  const saveVersionPreference = useCallback(
    async (version: 'full' | 'quantized' | 'compressed') => {
      try {
        await chrome.storage.local.set({ selectedVersion: version });
      } catch (error) {
        console.error('保存版本偏好失败:', error);
      }
    },
    [],
  );

  const savePortPreference = useCallback(async (port: number) => {
    try {
      await chrome.storage.local.set({ nativeServerPort: port });
      console.log(`端口偏好已保存: ${port}`);
    } catch (error) {
      console.error('保存端口偏好失败:', error);
    }
  }, []);

  const saveModelState = useCallback(async () => {
    try {
      const modelState = {
        status: modelInitializationStatus,
        downloadProgress: modelDownloadProgress,
        isDownloading: isModelDownloading,
        lastUpdated: Date.now(),
      };
      await chrome.storage.local.set({ modelState });
    } catch (error) {
      console.error('保存模型状态失败:', error);
    }
  }, [modelInitializationStatus, modelDownloadProgress, isModelDownloading]);

  const loadModelPreference = useCallback(async () => {
    try {
      const result = await chrome.storage.local.get([
        'selectedModel',
        'selectedVersion',
        'modelState',
        'semanticEngineState',
      ]);

      if (result.selectedModel) {
        const storedModel = result.selectedModel as string;
        console.log('📋 Stored model from storage:', storedModel);

        if (PREDEFINED_MODELS[storedModel as ModelPreset]) {
          setCurrentModel(storedModel as ModelPreset);
          console.log(`✅ Loaded valid model: ${storedModel}`);
        } else {
          console.warn(
            `⚠️ Stored model "${storedModel}" not found in PREDEFINED_MODELS, using default`,
          );
          setCurrentModel('multilingual-e5-small');
          await saveModelPreference('multilingual-e5-small');
        }
      } else {
        console.log('⚠️ No model found in storage, using default');
        setCurrentModel('multilingual-e5-small');
        await saveModelPreference('multilingual-e5-small');
      }

      setSelectedVersion('quantized');
      console.log('✅ Using quantized version (fixed)');

      await saveVersionPreference('quantized');

      if (result.modelState) {
        const modelState = result.modelState;

        if (modelState.status === 'ready') {
          setModelInitializationStatus('ready');
          setModelDownloadProgress(modelState.downloadProgress || 100);
          setIsModelDownloading(false);
        } else {
          setModelInitializationStatus('idle');
          setModelDownloadProgress(0);
          setIsModelDownloading(false);

          await saveModelState();
        }
      } else {
        setModelInitializationStatus('idle');
        setModelDownloadProgress(0);
        setIsModelDownloading(false);
      }

      if (result.semanticEngineState) {
        const semanticState = result.semanticEngineState;
        if (semanticState.status === 'ready') {
          setSemanticEngineStatus('ready');
          setSemanticEngineLastUpdated(semanticState.lastUpdated || Date.now());
        } else if (semanticState.status === 'error') {
          setSemanticEngineStatus('error');
          setSemanticEngineLastUpdated(semanticState.lastUpdated || Date.now());
        } else {
          setSemanticEngineStatus('idle');
        }
      } else {
        setSemanticEngineStatus('idle');
      }
    } catch (error) {
      console.error('❌ 加载模型偏好失败:', error);
    }
  }, [saveModelPreference, saveVersionPreference, saveModelState /* ... 모든 set 함수들 */]);

  const loadPortPreference = useCallback(async () => {
    try {
      const result = await chrome.storage.local.get(['nativeServerPort']);
      if (result.nativeServerPort) {
        setNativeServerPort(result.nativeServerPort);
        console.log(`端口偏好已加载: ${result.nativeServerPort}`);
      }
    } catch (error) {
      console.error('加载端口偏好失败:', error);
    }
  }, [setNativeServerPort]);

  const stopModelStatusMonitoring = useCallback(() => {
    if (statusMonitoringInterval.current) {
      clearInterval(statusMonitoringInterval.current);
      statusMonitoringInterval.current = null;
    }
  }, []); // ref는 의존성 배열에 필요 없음

  const startModelStatusMonitoring = useCallback(() => {
    if (statusMonitoringInterval.current) {
      clearInterval(statusMonitoringInterval.current);
    }

    statusMonitoringInterval.current = setInterval(async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'get_model_status',
        });

        if (response && response.success) {
          const status = response.status;
          setModelInitializationStatus(status.initializationStatus || 'idle');
          setModelDownloadProgress(status.downloadProgress || 0);
          setIsModelDownloading(status.isDownloading || false);

          if (status.initializationStatus === 'error') {
            setModelErrorMessage(status.errorMessage || getMessage('modelFailedStatus'));
            setModelErrorType(status.errorType || 'unknown');
          } else {
            setModelErrorMessage('');
            setModelErrorType('');
          }

          await saveModelState();

          if (status.initializationStatus === 'ready' || status.initializationStatus === 'error') {
            stopModelStatusMonitoring();
          }
        }
      } catch (error) {
        console.error('获取模型状态失败:', error);
      }
    }, 1000);
  }, [saveModelState, stopModelStatusMonitoring /* ... 모든 set 함수들 */]);

  const refreshStorageStats = useCallback(async () => {
    if (isRefreshingStats) return;

    setIsRefreshingStats(true);
    try {
      console.log('🔄 Refreshing storage statistics...');

      const response = await chrome.runtime.sendMessage({
        type: 'get_storage_stats',
      });

      if (response && response.success) {
        setStorageStats({
          indexedPages: response.stats.indexedPages || 0,
          totalDocuments: response.stats.totalDocuments || 0,
          totalTabs: response.stats.totalTabs || 0,
          indexSize: response.stats.indexSize || 0,
          isInitialized: response.stats.isInitialized || false,
        });
        console.log('✅ Storage stats refreshed:', storageStats);
      } else {
        console.error('❌ Failed to get storage stats:', response?.error);
        setStorageStats({
          indexedPages: 0,
          totalDocuments: 0,
          totalTabs: 0,
          indexSize: 0,
          isInitialized: false,
        });
      }
    } catch (error) {
      console.error('❌ Error refreshing storage stats:', error);
      setStorageStats({
        indexedPages: 0,
        totalDocuments: 0,
        totalTabs: 0,
        indexSize: 0,
        isInitialized: false,
      });
    } finally {
      setIsRefreshingStats(false);
    }
  }, [isRefreshingStats, storageStats /* ... 모든 set 함수들 */]);

  const hideClearDataConfirmation = useCallback(() => {
    setShowClearConfirmation(false);
  }, [setShowClearConfirmation]);

  const confirmClearAllData = useCallback(async () => {
    if (isClearingData) return;

    setIsClearingData(true);
    setClearDataProgress(getMessage('clearingStatus'));

    try {
      console.log('🗑️ Starting to clear all data...');

      const response = await chrome.runtime.sendMessage({
        type: 'clear_all_data',
      });

      if (response && response.success) {
        setClearDataProgress(getMessage('dataClearedNotification'));
        console.log('✅ All data cleared successfully');

        await refreshStorageStats();

        setTimeout(() => {
          setClearDataProgress('');
          hideClearDataConfirmation();
        }, 2000);
      } else {
        throw new Error(response?.error || 'Failed to clear data');
      }
    } catch (error: any) {
      console.error('❌ Failed to clear all data:', error);
      setClearDataProgress(`Failed to clear data: ${error?.message || 'Unknown error'}`);

      setTimeout(() => {
        setClearDataProgress('');
      }, 5000);
    } finally {
      setIsClearingData(false);
    }
  }, [isClearingData, refreshStorageStats, hideClearDataConfirmation /* ... 모든 set 함수들 */]);

  const switchModel = useCallback(
    async (newModel: ModelPreset) => {
      console.log(`🔄 switchModel called with newModel: ${newModel}`);

      if (isModelSwitching) {
        console.log('⏸️ Model switch already in progress, skipping');
        return;
      }

      // getModelInfo는 외부에 정의된 헬퍼 함수로 가정
      const isSameModel = newModel === currentModel;
      const currentModelInfo = currentModel
        ? getModelInfo(currentModel)
        : getModelInfo('multilingual-e5-small');
      const newModelInfo = getModelInfo(newModel);
      const isDifferentDimension = currentModelInfo.dimension !== newModelInfo.dimension;

      console.log(`📊 Switch analysis:`);
      console.log(`  - Same model: ${isSameModel} (${currentModel} -> ${newModel})`);
      console.log(
        `  - Current dimension: ${currentModelInfo.dimension}, New dimension: ${newModelInfo.dimension}`,
      );
      console.log(`  - Different dimension: ${isDifferentDimension}`);

      if (isSameModel && !isDifferentDimension) {
        console.log('✅ Same model and dimension - no need to switch');
        return;
      }

      const switchReasons = [];
      if (!isSameModel) switchReasons.push('different model');
      if (isDifferentDimension) switchReasons.push('different dimension');

      console.log(`🚀 Switching model due to: ${switchReasons.join(', ')}`);
      console.log(
        `📋 Model: ${currentModel} (${currentModelInfo.dimension}D) -> ${newModel} (${newModelInfo.dimension}D)`,
      );

      setIsModelSwitching(true);
      setModelSwitchProgress(getMessage('switchingModelStatus'));

      setModelInitializationStatus('downloading');
      setModelDownloadProgress(0);
      setIsModelDownloading(true);

      try {
        await saveModelPreference(newModel);
        await saveVersionPreference('quantized');
        await saveModelState();

        setModelSwitchProgress(getMessage('semanticEngineInitializingStatus'));

        startModelStatusMonitoring();

        const response = await chrome.runtime.sendMessage({
          type: 'switch_semantic_model',
          modelPreset: newModel,
          modelVersion: 'quantized',
          modelDimension: newModelInfo.dimension,
          previousDimension: currentModelInfo.dimension,
        });

        if (response && response.success) {
          setCurrentModel(newModel);
          setModelSwitchProgress(getMessage('successNotification'));
          console.log(
            '模型切换成功:',
            newModel,
            'version: quantized',
            'dimension:',
            newModelInfo.dimension,
          );

          setModelInitializationStatus('ready');
          setIsModelDownloading(false);
          await saveModelState();

          setTimeout(() => {
            setModelSwitchProgress('');
          }, 2000);
        } else {
          throw new Error(response?.error || 'Model switch failed');
        }
      } catch (error: any) {
        console.error('模型切换失败:', error);
        setModelSwitchProgress(`Model switch failed: ${error?.message || 'Unknown error'}`);

        setModelInitializationStatus('error');
        setIsModelDownloading(false);

        const errorMessage = error?.message || '未知错误';
        if (
          errorMessage.includes('network') ||
          errorMessage.includes('fetch') ||
          errorMessage.includes('timeout')
        ) {
          setModelErrorType('network');
          setModelErrorMessage(getMessage('networkErrorMessage'));
        } else if (
          errorMessage.includes('corrupt') ||
          errorMessage.includes('invalid') ||
          errorMessage.includes('format')
        ) {
          setModelErrorType('file');
          setModelErrorMessage(getMessage('modelCorruptedErrorMessage'));
        } else {
          setModelErrorType('unknown');
          setModelErrorMessage(errorMessage);
        }

        await saveModelState();

        setTimeout(() => {
          setModelSwitchProgress('');
        }, 8000);
      } finally {
        setIsModelSwitching(false);
      }
    },
    [
      isModelSwitching,
      currentModel,
      saveModelPreference,
      saveVersionPreference,
      saveModelState,
      startModelStatusMonitoring,
      /* ... 모든 set 함수들 */
    ],
  );

  // 이 함수는 React의 useEffect 훅 내부에서 호출되어야 합니다.
  const setupServerStatusListener = useCallback(() => {
    const listener = (message: any) => {
      if (message.type === BACKGROUND_MESSAGE_TYPES.SERVER_STATUS_CHANGED && message.payload) {
        setServerStatus(message.payload);
        console.log('Server status updated:', message.payload);
      }
    };

    chrome.runtime.onMessage.addListener(listener);

    // useEffect의 cleanup 함수에서 리스너를 제거해야 합니다.
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, [setServerStatus]); // setServerStatus는 안정적이므로 사실상 []와 동일

  useEffect(() => {
    (async () => {
      await loadPortPreference();
      await loadModelPreference();
      await checkNativeConnection();
      await checkServerStatus();
      await refreshStorageStats();
      await loadCacheStats();

      await checkSemanticEngineStatus();
      setupServerStatusListener();
    })();

    return () => {
      stopModelStatusMonitoring();
      stopSemanticEngineStatusPolling();
    };
  }, []);

  return <div></div>;
};

export default McpManager;
