import type { FC } from 'react';
import { ThreadListItemPrimitive, ThreadListPrimitive } from '@assistant-ui/react';
import { ArchiveIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { TooltipIconButton } from '@/components/assistant-ui/tooltip-icon-button';

export type Thread = {
  id: string;
  title?: string | null; // 스레드 제목
};

export type ThreadListProps = {
  threads: Thread[]; // 1. 상위에서 스레드 배열을 props로 받음
  activeThreadId?: string | null; // 현재 활성화된 스레드 ID
  onNewThread: () => void; // 2. "New Thread" 클릭 시 호출될 콜백
  onThreadSelect: (id: string) => void; // 특정 스레드를 선택했을 때 호출될 콜백
  onThreadTitleChange: (id: string, newTitle: string) => void;
  onThreadDelete: (id: string) => void;
};

export const ThreadList: FC<ThreadListProps> = ({
  threads,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  return (
    <ThreadListPrimitive.Root className="aui-root aui-thread-list-root flex flex-col items-stretch gap-1.5">
      <ThreadListNew onNewThread={onNewThread} />
      <ThreadListItems
        threads={threads}
        activeThreadId={activeThreadId}
        onThreadSelect={onThreadSelect}
        onThreadTitleChange={onThreadTitleChange}
        onThreadDelete={onThreadDelete}
      />
    </ThreadListPrimitive.Root>
  );
};

const ThreadListNew: FC<{ onNewThread: () => void }> = ({ onNewThread }) => {
  return (
    <ThreadListPrimitive.New asChild>
      <Button
        className="aui-thread-list-new flex items-center justify-start gap-1 rounded-lg px-2.5 py-2 text-start hover:bg-muted data-active:bg-muted"
        variant="ghost"
        onClick={onNewThread} // "New Thread" 이벤트를 상위로 전파
      >
        <PlusIcon />
        New Thread
      </Button>
    </ThreadListPrimitive.New>
  );
};

const ThreadListItems: FC<
  Omit<ThreadListProps, 'onNewThread'> // onNewThread를 제외한 나머지 props
> = ({ threads, activeThreadId, onThreadSelect, onThreadTitleChange, onThreadDelete }) => {
  return (
    // 원하는 컨테이너 태그 (예: div)
    <div className="flex flex-col gap-1.5">
      {threads.map((thread) => (
        <ThreadListItem
          key={thread.id}
          thread={thread}
          isActive={thread.id === activeThreadId}
          onThreadSelect={onThreadSelect}
          onThreadTitleChange={onThreadTitleChange}
          onThreadDelete={onThreadDelete}
        />
      ))}
    </div>
  );
};

// 개별 thread 객체와 콜백, 활성 상태(isActive)를 props로 받습니다.
const ThreadListItem: FC<{
  thread: Thread;
  isActive: boolean;
  onThreadSelect: (id: string) => void;
  onThreadTitleChange: (id: string, newTitle: string) => void;
  onThreadDelete: (id: string) => void;
}> = ({ thread, isActive, onThreadSelect, onThreadTitleChange, onThreadDelete }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(thread.title || 'New Chat');
  const handleSubmit = () => {
    setIsEditing(false);
    const trimmedTitle = editedTitle.trim();
    // 제목이 비어있지 않고, 기존 제목과 다를 경우에만 콜백 호출
    if (trimmedTitle && trimmedTitle !== (thread.title || 'New Chat')) {
      onThreadTitleChange(thread.id, trimmedTitle);
    }
  };
  // Enter 키로 저장
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSubmit();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setEditedTitle(thread.title || 'New Chat'); // Esc로 취소
    }
  };
  // 포커스가 떠나면 저장
  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    handleSubmit();
  };
  // 수정 중일 때 UI
  if (isEditing) {
    return (
      <ThreadListItemPrimitive.Root
        className="aui-thread-list-item flex items-center gap-2 rounded-lg"
        data-active={isActive ? 'true' : undefined}
      >
        <input
          type="text"
          value={editedTitle}
          onChange={(e) => setEditedTitle(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          autoFocus
          className="aui-thread-list-item-input flex-grow bg-transparent px-3 py-2 text-sm outline-none ring-2 ring-primary rounded-lg"
        />
      </ThreadListItemPrimitive.Root>
    );
  }

  // 기본 상태 UI (수정 중 아닐 때)
  return (
    <ThreadListItemPrimitive.Root
      // 'group' 클래스 추가
      className="aui-thread-list-item group flex items-center gap-2 rounded-lg transition-all hover:bg-muted focus-visible:bg-muted data-[active=true]:bg-muted" 
      data-active={isActive ? 'true' : undefined}
    >
      {/* 제목 버튼 */}
      <button
        type="button"
        className="aui-thread-list-item-trigger flex-grow px-3 py-2 text-start"
        onClick={() => onThreadSelect(thread.id)}
      >
        <ThreadListItemTitle thread={thread} />
      </button>
      {/* 수정/삭제 아이콘 버튼 영역 */}
      <ThreadListItemActions
        threadId={thread.id}
        onEditClick={() => {
          setIsEditing(true);
          setEditedTitle(thread.title || 'New Chat');
        }}
        onDeleteClick={onThreadDelete}
      />
    </ThreadListItemPrimitive.Root>
  );
};
// ThreadListItemPrimitive.Title 대신 thread 객체의 title을 직접 렌더링합니다.
const ThreadListItemTitle: FC<{ thread: Thread }> = ({ thread }) => {
  return <span className="aui-thread-list-item-title text-sm">{thread.title || 'New Chat'}</span>;
};
// ThreadListItemArchive 대신 수정/삭제 버튼을 렌더링합니다.
const ThreadListItemActions: FC<{
  threadId: string;
  onEditClick: () => void;
  onDeleteClick: (id: string) => void;
}> = ({ threadId, onEditClick, onDeleteClick }) => {
  return (
    // 'group-hover'를 사용해 마우스 오버 시에만 보이게 함
    <div className="aui-thread-list-item-actions mr-3 ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
      <TooltipIconButton
        className="size-4 p-0 text-foreground hover:text-primary"
        variant="ghost"
        tooltip="Edit title"
        onClick={onEditClick}
      >
        <PencilIcon />
      </TooltipIconButton>
      <TooltipIconButton
        className="size-4 p-0 text-destructive hover:text-destructive/80"
        variant="ghost"
        tooltip="Delete thread"
        onClick={() => onDeleteClick(threadId)}
      >
        <Trash2Icon />
      </TooltipIconButton>
    </div>
  );
};
