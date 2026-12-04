import { render, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import userEvent from '@testing-library/user-event';
import { createMockTagCenterClient, type MockClientOptions, type MockClient } from '../mock/client';
import type { ReactElement } from 'react';

export function makeClient(overrides: MockClientOptions = {}): MockClient {
  return createMockTagCenterClient({
    referenceLatencyMs: 0,
    writeLatencyMs: 0,
    ...overrides,
  });
}

export function renderUi(ui: ReactElement): ReturnType<typeof render> {
  return render(ui);
}

export function setupUser(): UserEvent {
  return userEvent.setup();
}

// 通过下拉容器上的 testid 定位输入框，不依赖提示文案做选择器。
export async function openSelect(user: UserEvent, holderTestId: string, scope?: HTMLElement): Promise<HTMLElement[]> {
  const root = scope ?? document.body;
  const holder = root.querySelector<HTMLElement>(`[data-testid="${holderTestId}"]`);
  if (!holder) throw new Error(`找不到下拉容器：${holderTestId}`);
  const input = holder.querySelector('input');
  if (!input) throw new Error(`下拉容器内没有输入框：${holderTestId}`);
  await user.click(input);
  return Array.from(document.querySelectorAll<HTMLElement>('.t-select-option'));
}

export function optionLabels(options: HTMLElement[]): string[] {
  return options.map((option) => (option.textContent ?? '').trim());
}

export async function pickOption(user: UserEvent, label: string): Promise<void> {
  const options = Array.from(document.querySelectorAll<HTMLElement>('.t-select-option'));
  const target = options.find((option) => (option.textContent ?? '').trim() === label);
  if (!target) throw new Error(`找不到选项：${label}，可选：${optionLabels(options).join('|')}`);
  await user.click(target);
}

export function buttonByTestId(testId: string): HTMLButtonElement {
  const element = screen.getByTestId(testId);
  const button = element.closest('button');
  if (!button) throw new Error(`testid ${testId} 未渲染在 button 上`);
  return button as HTMLButtonElement;
}
