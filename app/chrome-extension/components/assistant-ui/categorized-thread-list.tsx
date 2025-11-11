import type { FC } from 'react';
// 1. 기존 ThreadList 컴포넌트와 타입을 임포트합니다.
import {
  ThreadList,
  type Thread,
  type ThreadListProps,
} from './thread-list';

/**
 * 2. 카테고리 데이터 구조를 정의합니다.
 */
export type ThreadCategory = {
  id: string; // 카테고리 고유 ID
  name: string; // 표시될 카테고리 이름 (예: "Today", "Previous 7 Days")
  threads: Thread[]; // 이 카테고리에 속한 스레드 배열
};

/**
 * 3. 새 상위 컴포넌트의 Props를 정의합니다.
 */
export type CategorizedThreadListProps = Omit<ThreadListProps, 'threads'> & {
  categories: ThreadCategory[];
  // 4. 모든 핸들러는 그대로 전달받습니다.
  //    onNewThread는 클릭된 카테고리 ID를 알아야 할 수 있으므로 수정합니다.
  onNewThread: (categoryId: string) => void; 
}

/**
 * 5. 카테고리별로 ThreadList를 감싸는 새 컴포넌트
 */
export const CategorizedThreadList: FC<CategorizedThreadListProps> = ({
  categories,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  return (
    // 전체 카테고리 목록을 감싸는 컨테이너
    <div className="flex flex-col gap-4">
      {categories.map((category) => (
        // 6. 개별 카테고리 블록 (제목 + 리스트)
        <div key={category.id} className="flex flex-col gap-2">
          
          {/* 7. 카테고리 제목 (예: "Today") */}
          <h3 className="text-sm font-medium text-muted-foreground px-4">
            {category.name}
          </h3>

          {/* 8. [요청] ThreadList 왼쪽에 여백(padding-left) 추가 */}
          <div className="pl-2">
            <ThreadList
              threads={category.threads}
              activeThreadId={activeThreadId}
              
              // 9. 핸들러를 하위 ThreadList로 전달
              onThreadSelect={onThreadSelect}
              onThreadTitleChange={onThreadTitleChange}
              onThreadDelete={onThreadDelete}
              
              // 10. onNewThread가 호출되면, 어떤 카테고리에서
              //     눌렸는지 알 수 있도록 category.id를 전달합니다.
              onNewThread={() => onNewThread(category.id)}
            />
          </div>
        </div>
      ))}
    </div>
  );
};
