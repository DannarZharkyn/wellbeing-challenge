'use client';

import * as SelectPrimitive from '@radix-ui/react-select';
import type { ComponentProps } from 'react';
import { Icon } from '../ui';

/* Follows the shadcn/ui Select (Radix underneath), styled with the app's own CSS and icons. */
export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({
  children,
  ...props
}: Omit<ComponentProps<typeof SelectPrimitive.Trigger>, 'className'>) {
  return (
    <SelectPrimitive.Trigger className="select-trigger" {...props}>
      {children}
      <SelectPrimitive.Icon asChild>
        <span className="select-chevron down">
          <Icon name="chevron" size={17} />
        </span>
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({ children }: { children: React.ReactNode }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content className="select-content" position="popper" sideOffset={6}>
        <SelectPrimitive.ScrollUpButton className="select-scroll">
          <span className="select-chevron up">
            <Icon name="chevron" size={15} />
          </span>
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="select-viewport">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="select-scroll">
          <span className="select-chevron down">
            <Icon name="chevron" size={15} />
          </span>
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <SelectPrimitive.Item className="select-item" value={value}>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="select-item-check">
        <Icon name="check" size={16} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}
