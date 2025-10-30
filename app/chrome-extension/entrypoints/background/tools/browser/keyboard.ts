import { createErrorResponse, ToolResult } from '@/common/tool-handler';
import { BaseBrowserToolExecutor } from '../base-browser';
import { TOOL_NAMES } from 'chrome-mcp-shared';
import { TOOL_MESSAGE_TYPES } from '@/common/message-types';
import { TIMEOUTS, ERROR_MESSAGES } from '@/common/constants';


/**
 * Chrome DevTools Protocol (CDP)의 'Input.dispatchKeyEvent'에서 사용할 키 정의 맵.
 * 키: 'keyboard-helper.js'에서 사용하던 소문자 단순 키 이름
 * 값: {
 * key: KeyboardEvent.key 값
 * code: KeyboardEvent.code 값
 * text: 인쇄 가능한 문자인 경우, 해당 문자 (Shift가 적용되지 않은 기본 문자)
 * }
 */
const KEY_DEFINITIONS: Record<string, { key: string, code: string, text?: string }> = {
  // 특수 키 (기존 SPECIAL_KEY_MAP 기반)
  'enter': { key: 'Enter', code: 'Enter', text: '\r' },
  'tab': { key: 'Tab', code: 'Tab', text: '\t' },
  'esc': { key: 'Escape', code: 'Escape' },
  'escape': { key: 'Escape', code: 'Escape' },
  'space': { key: ' ', code: 'Space', text: ' ' },
  'backspace': { key: 'Backspace', code: 'Backspace' },
  'delete': { key: 'Delete', code: 'Delete' },
  'del': { key: 'Delete', code: 'Delete' },
  'up': { key: 'ArrowUp', code: 'ArrowUp' },
  'arrowup': { key: 'ArrowUp', code: 'ArrowUp' },
  'down': { key: 'ArrowDown', code: 'ArrowDown' },
  'arrowdown': { key: 'ArrowDown', code: 'ArrowDown' },
  'left': { key: 'ArrowLeft', code: 'ArrowLeft' },
  'arrowleft': { key: 'ArrowLeft', code: 'ArrowLeft' },
  'right': { key: 'ArrowRight', code: 'ArrowRight' },
  'arrowright': { key: 'ArrowRight', code: 'ArrowRight' },
  'home': { key: 'Home', code: 'Home' },
  'end': { key: 'End', code: 'End' },
  'pageup': { key: 'PageUp', code: 'PageUp' },
  'pagedown': { key: 'PageDown', code: 'PageDown' },
  'insert': { key: 'Insert', code: 'Insert' },

  // F1-F12 (F13-F24도 포함)
  ...Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [
      `f${i + 1}`,
      { key: `F${i + 1}`, code: `F${i + 1}` },
    ]),
  ),

  // 알파벳 (a-z)
  ...Object.fromEntries(
    'abcdefghijklmnopqrstuvwxyz'.split('').map((char) => [
      char,
      { key: char, code: `Key${char.toUpperCase()}`, text: char },
    ]),
  ),

  // 숫자 (0-9)
  ...Object.fromEntries(
    '0123456789'.split('').map((char) => [
      char,
      { key: char, code: `Digit${char}`, text: char },
    ]),
  ),

  // 심볼 (US 레이아웃 기준)
  '`': { key: '`', code: 'Backquote', text: '`' },
  '-': { key: '-', code: 'Minus', text: '-' },
  '=': { key: '=', code: 'Equal', text: '=' },
  '[': { key: '[', code: 'BracketLeft', text: '[' },
  ']': { key: ']', code: 'BracketRight', text: ']' },
  '\\': { key: '\\', code: 'Backslash', text: '\\' },
  ';': { key: ';', code: 'Semicolon', text: ';' },
  '\'': { key: '\'', code: 'Quote', text: '\'' },
  ',': { key: ',', code: 'Comma', text: ',' },
  '.': { key: '.', code: 'Period', text: '.' },
  '/': { key: '/', code: 'Slash', text: '/' },

  // Numpad 키
  'numpad0': { key: '0', code: 'Numpad0', text: '0' },
  'numpad1': { key: '1', code: 'Numpad1', text: '1' },
  'numpad2': { key: '2', code: 'Numpad2', text: '2' },
  'numpad3': { key: '3', code: 'Numpad3', text: '3' },
  'numpad4': { key: '4', code: 'Numpad4', text: '4' },
  'numpad5': { key: '5', code: 'Numpad5', text: '5' },
  'numpad6': { key: '6', code: 'Numpad6', text: '6' },
  'numpad7': { key: '7', code: 'Numpad7', text: '7' },
  'numpad8': { key: '8', code: 'Numpad8', text: '8' },
  'numpad9': { key: '9', code: 'Numpad9', text: '9' },
  'numpadmultiply': { key: '*', code: 'NumpadMultiply', text: '*' },
  'numpadadd': { key: '+', code: 'NumpadAdd', text: '+' },
  'numpadsubtract': { key: '-', code: 'NumpadSubtract', text: '-' },
  'numpaddecimal': { key: '.', code: 'NumpadDecimal', text: '.' },
  'numpaddivide': { key: '/', code: 'NumpadDivide', text: '/' },
  'numpadenter': { key: 'Enter', code: 'NumpadEnter', text: '\r' },

  // 모디파이어 키 (단독으로 눌렀을 때)
  'ctrl': { key: 'Control', code: 'ControlLeft' },
  'control': { key: 'Control', code: 'ControlLeft' },
  'alt': { key: 'Alt', code: 'AltLeft' },
  'shift': { key: 'Shift', code: 'ShiftLeft' },
  'meta': { key: 'Meta', code: 'MetaLeft' },
  'command': { key: 'Meta', code: 'MetaLeft' },
  'cmd': { key: 'Meta', code: 'MetaLeft' },
};

function parseKeyCombo(comboString: string) {
  const parts = comboString.split('+').map(p => p.trim().toLowerCase());
  const modifiers = {
    ctrl: false,
    alt: false,
    shift: false,
    meta: false,
  };
  let mainKey: string | null = null;

  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') modifiers.ctrl = true;
    else if (part === 'alt') modifiers.alt = true;
    else if (part === 'shift') modifiers.shift = true;
    else if (part === 'meta' || part === 'command' || part === 'cmd') modifiers.meta = true;
    else mainKey = part;
  }
  
  if (!mainKey) {
     // 'ctrl'만 입력된 경우, mainKey를 'ctrl'로 간주
     if (parts.length === 1 && (parts[0] in modifiers || parts[0] in KEY_DEFINITIONS)) {
        mainKey = parts[0];
     } else {
        throw new Error(`Invalid key combination: ${comboString}`);
     }
  }

  return { modifiers, mainKey };
}

// Input.dispatchKeyEvent의 modifiers 비트마스크 생성
function getModifiersBitmask(modifiers: { ctrl: boolean, alt: boolean, shift: boolean, meta: boolean }): number {
  let mask = 0;
  if (modifiers.alt) mask |= 1;
  if (modifiers.ctrl) mask |= 2;
  if (modifiers.meta) mask |= 4;
  if (modifiers.shift) mask |= 8;
  return mask;
}

interface KeyboardToolParams {
  keys: string; // Required: string representing keys or key combinations to simulate (e.g., "Enter", "Ctrl+C")
  selector?: string; // Optional: CSS selector for target element to send keyboard events to
  delay?: number; // Optional: delay between keystrokes in milliseconds
}

/**
 * Tool for simulating keyboard input on web pages
 */
class KeyboardTool extends BaseBrowserToolExecutor {
  name = TOOL_NAMES.BROWSER.KEYBOARD;

  /**
   * Execute keyboard operation
   */
  async execute(args: KeyboardToolParams): Promise<ToolResult> {
    const { keys, selector, delay = TIMEOUTS.KEYBOARD_DELAY } = args;
    let isDebuggerAttachedByUs = false;
    console.log(`Starting keyboard operation with options:`, args);

    if (!keys) {
      return createErrorResponse(
        ERROR_MESSAGES.INVALID_PARAMETERS + ': Keys parameter must be provided',
      );
    }

    try {
      // Get current tab
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tabs[0]) {
        return createErrorResponse(ERROR_MESSAGES.TAB_NOT_FOUND);
      }

      const tab = tabs[0];
      if (!tab.id) {
        return createErrorResponse(ERROR_MESSAGES.TAB_NOT_FOUND + ': Active tab has no ID');
      }
      const tabId = tabs[0].id;
// 1. 디버거 연결 (이미 연결되어 있는지 확인)
      try {
        await chrome.debugger.attach({ tabId }, '1.3');
        isDebuggerAttachedByUs = true;
      } catch (e: any) {
        if (!e.message.includes('already attached')) {
          throw new Error(`Failed to attach debugger: ${e.message}`);
        }
        // 이미 연결되어 있다면, 우리가 연결한 것이 아니라고 가정
      }

      // 2. (선택 사항) 셀렉터가 있다면 해당 요소에 포커스
      if (selector) {
        await chrome.debugger.sendCommand({ tabId }, 'DOM.getDocument');
        await chrome.debugger.sendCommand({ tabId }, 'Runtime.evaluate', {
          expression: `document.querySelector('${selector}').focus()`,
        });
      }

      // 3. 키 시퀀스 처리
      const keyCombinations = keys.split(',').map(k => k.trim()).filter(k => k.length > 0);

      for (const comboString of keyCombinations) {
        // (단순화를 위해 "Enter" 같은 특수 키만 처리하는 예시)
        // (복잡한 조합(Ctrl+C)은 dispatchKeyEvent를 여러 번 호출해야 함)
        const { modifiers, mainKey } = parseKeyCombo(comboString);
        const keyDef = KEY_DEFINITIONS[mainKey];
        if (!keyDef) {
          throw new Error(`Unknown key: ${mainKey}`);
        }
        const modifiersBitmask = getModifiersBitmask(modifiers);

        // 4. Input.dispatchKeyEvent CDP 명령 전송
        await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
          type: 'keyDown',
          modifiers: modifiersBitmask,
          key: keyDef.key,
          code: keyDef.code,
          text: (keyDef.text && !modifiers.ctrl && !modifiers.meta) ? keyDef.text : undefined,
          // 참고: Shift가 눌렸을 때 'a'를 'A'로 바꾸는 로직은
          // Input.dispatchKeyEvent가 자동으로 처리해주는 것을 기대하거나,
          // 여기서 명시적으로 (e.g., text: 'A') 처리해야 할 수도 있습니다.
          // 우선은 기본 text를 보내는 것이 간단합니다.
        });
        
        await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
          type: 'keyUp',
          modifiers: modifiersBitmask,
          key: keyDef.key,
          code: keyDef.code,
        });

        if (delay > 0) {
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }

      return {
        content: [{ type: 'text', text: JSON.stringify({ success: true, message: `Keyboard events (${keys}) simulated` }) }],
        isError: false,
      };

      // await this.injectContentScript(tab.id, ['inject-scripts/keyboard-helper.js']);

      // // Send keyboard simulation message to content script
      // const result = await this.sendMessageToTab(tab.id, {
      //   action: TOOL_MESSAGE_TYPES.SIMULATE_KEYBOARD,
      //   keys,
      //   selector,
      //   delay,
      // });

      // if (result.error) {
      //   return createErrorResponse(result.error);
      // }

      // return {
      //   content: [
      //     {
      //       type: 'text',
      //       text: JSON.stringify({
      //         success: true,
      //         message: result.message || 'Keyboard operation successful',
      //         targetElement: result.targetElement,
      //         results: result.results,
      //       }),
      //     },
      //   ],
      //   isError: false,
      // };
    } catch (error) {
      console.error('Error in keyboard operation:', error);
      return createErrorResponse(
        `Error simulating keyboard events: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

export const keyboardTool = new KeyboardTool();
