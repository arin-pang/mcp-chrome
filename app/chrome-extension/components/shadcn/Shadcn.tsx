'use client';

import { MenuIcon, SettingsIcon, ShareIcon } from 'lucide-react';
import type { TooltipContentProps } from '@radix-ui/react-tooltip';
// import Image from "next/image";
import { ComponentPropsWithRef, type FC } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import icon from '@/public/favicon/icon.svg';
import { Sheet, SheetContent, SheetTrigger } from '../ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { ModelPicker } from './ModelPicker';
import { Thread } from '@/components/assistant-ui/thread';
import { ThreadList, ThreadListProps } from '@/components/assistant-ui/thread-list';

type ButtonWithTooltipProps = ComponentPropsWithRef<typeof Button> & {
  tooltip: string;
  side?: TooltipContentProps['side'];
};

const ButtonWithTooltip: FC<ButtonWithTooltipProps> = ({
  children,
  tooltip,
  side = 'top',
  ...rest
}) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button {...rest}>
          {children}
          <span className="sr-only">{tooltip}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{tooltip}</TooltipContent>
    </Tooltip>
  );
};

const TopLeft: FC = () => {
  return (
    <div className="flex h-full w-full items-center gap-2 px-3 text-sm font-semibold">
      <img src={icon} alt="logo" className="inline size-4 dark:hue-rotate-180 dark:invert" />
      <span>MCP-Chrome-Anywhere</span>
    </div>
  );
};

type MainLeftProps = ThreadListProps;
const MainLeft: FC<MainLeftProps> = ({
  threads,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  return (
    <ThreadList
      threads={threads}
      activeThreadId={activeThreadId}
      onNewThread={onNewThread}
      onThreadSelect={onThreadSelect}
      onThreadTitleChange={onThreadTitleChange}
      onThreadDelete={onThreadDelete}
    />
  );
};

type LeftBarSheetProps = ThreadListProps;
const LeftBarSheet: FC<LeftBarSheetProps> = ({
  threads,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" className="shrink-0 md:hidden">
          <MenuIcon className="size-4" />
          <span className="sr-only">Toggle navigation menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex flex-col">
        <div className="mt-4 flex flex-col gap-1">
          <TopLeft />
          <div className="mt-10" />
          <MainLeft
            threads={threads}
            activeThreadId={activeThreadId}
            onNewThread={onNewThread}
            onThreadSelect={onThreadSelect}
            onThreadTitleChange={onThreadTitleChange}
            onThreadDelete={onThreadDelete}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};

type HeaderProps = ThreadListProps;
const Header: FC<HeaderProps> = ({
  threads,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  return (
    <header className="flex gap-2">
      <LeftBarSheet
        threads={threads}
        activeThreadId={activeThreadId}
        onNewThread={onNewThread}
        onThreadSelect={onThreadSelect}
        onThreadTitleChange={onThreadTitleChange}
        onThreadDelete={onThreadDelete}
      />
      <ModelPicker />
      <div className="flex ml-auto shrink-0 gap-2">
      <ButtonWithTooltip
        variant="outline"
        size="icon"
        tooltip="Share"
        side="bottom"
      >
        <ShareIcon className="size-4" />
      </ButtonWithTooltip>
      <ButtonWithTooltip
        variant="outline"
        size="icon"
        tooltip="Settings"
        side="bottom"
      >
        <SettingsIcon className="size-4" />
      </ButtonWithTooltip>
      </div>
    </header>
  );
};

type ShadcnProps = ThreadListProps;

export const Shadcn: FC<ShadcnProps> = ({
  threads,
  activeThreadId,
  onNewThread,
  onThreadSelect,
  onThreadTitleChange,
  onThreadDelete,
}) => {
  const sideStyle = 'bg-muted/40 px-3 py-2';
  const topStyle = 'border-b';
  const leftStyle = 'border-r hidden md:block';

  return (
    <div className="grid h-screen w-full grid-flow-col grid-rows-[auto_1fr] md:grid-cols-[250px_1fr]">
      <div className={cn(sideStyle, leftStyle, topStyle)}>
        <TopLeft />
      </div>
      <div className={cn(sideStyle, leftStyle, 'overflow-y-auto')}>
        <MainLeft
          threads={threads}
          activeThreadId={activeThreadId}
          onNewThread={onNewThread}
          onThreadSelect={onThreadSelect}
          onThreadTitleChange={onThreadTitleChange}
          onThreadDelete={onThreadDelete}
        />
      </div>
      <div className={cn(sideStyle, topStyle)}>
        <Header
          threads={threads}
          activeThreadId={activeThreadId}
          onNewThread={onNewThread}
          onThreadSelect={onThreadSelect}
          onThreadTitleChange={onThreadTitleChange}
          onThreadDelete={onThreadDelete}
        />
      </div>
      <div className="overflow-hidden bg-background">
        <Thread />
      </div>
    </div>
  );
};
