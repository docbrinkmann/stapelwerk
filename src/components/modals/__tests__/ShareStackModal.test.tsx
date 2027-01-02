import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { StackCreateSchema } from '@/lib/validation/stack-schemas';
import { serviceBrowserQueryClient } from '@/lib/query/query-client';
import { TRPCProvider } from '@/trpc/react-client';
import { SaveStackModal } from '@/components/SaveStackModal';
import { useStackBuilderStore } from '@/stores/stack-builder';
import type { Service } from '@/types/service';
import ShareStackModal from '../ShareStackModal';

// Real builder store, save dialog and API client. Only the server is replaced: it
// keeps the stacks in a map and, like the real one, checks what it is sent.
const db = new Map<string, { id: string; name: string; isPublic: boolean }>();
const calls: Array<{ path: string; input: any }> = [];
const of = (path: string): unknown[] => calls.filter((c) => c.path === path).map((c) => c.input);

function answer(path: string, input: any): unknown {
  calls.push({ path, input });
  if (path === 'stacks.create') {
    const { name, isPublic = false } = StackCreateSchema.parse(input);
    const stack = { id: `db-${db.size + 1}`, name, isPublic };
    db.set(stack.id, stack);
    return stack;
  }
  const stack = db.get(input.id);
  if (!stack) throw new Error('Stack not found');
  if (path === 'stacks.update') Object.assign(stack, input);
  return { ...stack };
}
/** A busy server: a change takes effect late, and what was read before it arrives even later. */
let busy = false;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const server = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const { pathname, searchParams } = new URL(String(url), 'http://localhost');
  if (busy && pathname.includes('stacks.update')) await pause(100);
  const inputs = JSON.parse(String(init?.body ?? searchParams.get('input')));
  const results = pathname.replace('/api/trpc/', '').split(',').map((path, i) => {
    try {
      return { result: { data: answer(path, inputs[i]) } };
    } catch (error) {
      return { error: { message: String(error), code: -32600, data: { code: 'BAD_REQUEST', httpStatus: 400, path } } };
    }
  });
  if (busy && pathname.includes('stacks.get')) await pause(300);
  return new Response(JSON.stringify(results), { headers: { 'Content-Type': 'application/json' } });
};

const service = (id: number, env: Service['env'] = []): Service => ({
  id,
  name: `svc-${id}`,
  slug: `svc-${id}`,
  description: '',
  dockerImage: `svc-${id}`,
  version: 'latest',
  category: { id: 1, name: 'Tools', slug: 'tools' },
  ports: [],
  environmentVariables: {},
  env,
});
const builder = () => useStackBuilderStore.getState();
const user = userEvent.setup();

const open = (props: Partial<React.ComponentProps<typeof ShareStackModal>> = {}) =>
  render(<TRPCProvider><ShareStackModal isOpen onClose={() => {}} {...props} /></TRPCProvider>);
const publicSwitch = () => screen.getByRole('switch');
const link = () => screen.queryByDisplayValue(/\/shared\//) as HTMLInputElement | null;

const sharePublicly = async (): Promise<void> => {
  open();
  await user.click(publicSwitch());
  await user.click(screen.getByRole('button', { name: 'Share stack' }));
};
const saveAs = async (name: string): Promise<void> => {
  const input = await screen.findByPlaceholderText('My Development Stack');
  await user.clear(input);
  await user.type(input, name);
  await user.click(screen.getByRole('button', { name: /^save stack$/i }));
};

describe('ShareStackModal', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', server);
    serviceBrowserQueryClient.clear();
    busy = false;
    db.clear();
    calls.length = 0;
    builder().clearStack();
    builder().addService(service(1));
  });

  it('saves a new builder stack under a name first, then shares exactly that one', async () => {
    await sharePublicly();
    expect(of('stacks.update')).toEqual([]);

    await saveAs('Media');
    await waitFor(() => expect(link()?.value).toMatch(/\/shared\/db-1$/));
    expect(of('stacks.update')).toEqual([{ id: 'db-1', isPublic: true }]);
    expect(of('stacks.create')).toHaveLength(1);
  });

  // The dialog asks for the new stack while it is being shared
  it('is not fooled by an answer from before the change', async () => {
    busy = true;
    await sharePublicly();
    await saveAs('Media');
    await waitFor(() => expect(of('stacks.update')).toHaveLength(1));
    await pause(500);
    expect(link()?.value).toMatch(/\/shared\/db-1$/);
  });

  it('saves the password the exported compose already carries', async () => {
    builder().addService(service(2, [{ name: 'DB_PASSWORD', description: '', required: true, secret: true }]));
    const password = /DB_PASSWORD: "(\S+)"/.exec(builder().exportDockerCompose())?.[1];

    await sharePublicly();
    await saveAs('Media');
    await waitFor(() => expect(of('stacks.create')).toHaveLength(1));
    const [{ services }] = of('stacks.create') as any[];
    expect(services[1].configuration.environmentVariables).toEqual({ DB_PASSWORD: password });
  });

  it('shares a stack saved before without saving a copy', async () => {
    const dialog = render(
      <TRPCProvider><SaveStackModal isOpen onClose={() => {}} stackServices={builder().services} /></TRPCProvider>,
    );
    await saveAs('Media');
    await waitFor(() => expect(builder().id).toBe('db-1'));
    dialog.unmount();

    open();
    await waitFor(() => expect(publicSwitch()).toBeEnabled());
    await user.click(publicSwitch());
    await user.click(screen.getByRole('button', { name: 'Share stack' }));
    await waitFor(() => expect(link()?.value).toMatch(/\/shared\/db-1$/));
    expect(of('stacks.create')).toHaveLength(1);
  });

  it('asks to save again after an edit instead of sharing the old version', async () => {
    useStackBuilderStore.setState({ id: 'db-old', name: 'Media' });
    builder().addService(service(2));

    await sharePublicly();
    expect(await screen.findByTestId('save-stack-modal')).toBeInTheDocument();
    expect(of('stacks.update')).toEqual([]);
  });

  // It used to open as private, and the button then withdrew the stack.
  it('shows a shared stack as shared, with its link, and ends that only on request', async () => {
    db.set('dash-1', { id: 'dash-1', name: 'Blog', isPublic: true });
    open({ initialStack: { id: 'dash-1', name: 'Blog' } });
    await waitFor(() => expect(publicSwitch()).toBeChecked());
    expect(link()?.value).toMatch(/\/shared\/dash-1$/);
    expect(screen.getByRole('button', { name: 'Share stack' })).toBeDisabled();

    await user.click(publicSwitch());
    await user.click(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(link()).toBeNull());
    expect(of('stacks.update')).toEqual([{ id: 'dash-1', isPublic: false }]);
  });

  it('asks again instead of trusting what a page loaded minutes ago', async () => {
    db.set('dash-2', { id: 'dash-2', name: 'Blog', isPublic: false });
    const first = open({ initialStack: { id: 'dash-2', name: 'Blog' } });
    await waitFor(() => expect(publicSwitch()).toBeEnabled());
    first.unmount();
    db.get('dash-2')!.isPublic = true; // shared in another tab

    open({ initialStack: { id: 'dash-2', name: 'Blog' } });
    await waitFor(() => expect(publicSwitch()).toBeChecked());
    expect(link()?.value).toMatch(/\/shared\/dash-2$/);
  });

  it('offers nothing the server ignores', async () => {
    open();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.queryAllByRole('combobox')).toEqual([]);
    expect(screen.queryAllByRole('textbox')).toEqual([]);
  });
});
