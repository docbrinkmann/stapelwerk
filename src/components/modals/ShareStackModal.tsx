'use client';

import React, { useState } from 'react';
import { Copy, ExternalLink, Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { SaveStackModal } from '@/components/SaveStackModal';
import { useT } from '@/lib/i18n/client';
import { useStackBuilder } from '@/stores/stack-builder';
import { trpc } from '@/utils/trpc';

interface ShareStackModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** A saved stack. Without it, the one in the builder is shared. */
  initialStack?: { id: string; name: string };
}

const ShareStackModal: React.FC<ShareStackModalProps> = ({ isOpen, onClose, initialStack }) => {
  const t = useT();
  const { toast } = useToast();
  const builder = useStackBuilder();
  const id = initialStack?.id ?? builder.id;
  const name = initialStack?.name ?? builder.name;

  // Only the database knows whether a stack is shared; one that is not there is not.
  const utils = trpc.useUtils();
  const saved = trpc.stacks.get.useQuery(
    { id: id ?? '' },
    { enabled: !!id, retry: false, refetchOnMount: 'always' }, // may have changed elsewhere since
  );
  const isShared = saved.data?.isPublic ?? false;
  const url = id && isShared ? `${window.location.origin}/shared/${id}` : '';

  const [choice, setChoice] = useState<boolean>();
  const isPublic = choice ?? isShared;
  const [showSaveModal, setShowSaveModal] = useState(false);
  const updateStack = trpc.stacks.update.useMutation();

  const share = async (stackId: string): Promise<void> => {
    try {
      const stack = await updateStack.mutateAsync({ id: stackId, isPublic });
      await utils.stacks.get.cancel({ id: stackId }); // may still bring the state from before
      utils.stacks.get.setData({ id: stackId }, stack);
      void utils.stacks.list.invalidate();
      toast({ title: t(isPublic ? 'ops.publicStackOn' : 'ops.publicStackOff') });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast({ title: t('ops.updateFailed', { message }), variant: 'destructive' });
    }
  };

  const copyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: t('catalog.toastShareUrlCopiedTitle') });
    } catch {
      toast({ title: t('catalog.toastCopyShareUrlFailedDesc'), variant: 'destructive' });
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <Share2 className="h-5 w-5" aria-hidden="true" />
                {name ? `${t('builder.shareSubmit')}: ${name}` : t('builder.shareSubmit')}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="share-public">{t('ops.publicStack')}</Label>
                <p className="text-sm text-muted-foreground">
                  {t(isPublic ? 'builder.sharePublicOn' : 'ops.publicStackOff')}
                </p>
              </div>
              <Switch
                id="share-public"
                checked={isPublic}
                onCheckedChange={setChoice}
                disabled={saved.isFetching || saved.isError}
              />
            </div>

            {url && (
              <div className="space-y-2">
                <Label htmlFor="share-link">{t('builder.shareLink')}</Label>
                <div className="flex gap-2">
                  <Input id="share-link" value={url} readOnly className="flex-1 font-mono text-sm" />
                  <Button variant="outline" size="icon" onClick={() => void copyLink()} aria-label={t('common.copy')}>
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => window.open(url, '_blank', 'noopener')}
                    aria-label={t('builder.shareOpenLink')}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {saved.error && <p className="text-sm text-destructive">{saved.error.message}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t('common.close')}
            </Button>
            {/* /shared/<id> reads from the database: a builder stack that is not saved
                there, or was changed since, goes through the save dialog first. */}
            <Button
              onClick={() => (id ? void share(id) : setShowSaveModal(true))}
              disabled={isPublic === isShared || updateStack.isPending}
            >
              {t(isShared && !isPublic ? 'builder.shareStop' : 'builder.shareSubmit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showSaveModal && (
        <SaveStackModal
          isOpen={showSaveModal}
          onClose={() => setShowSaveModal(false)}
          stackServices={builder.services}
          onSaved={(stack) => void share(stack.id)}
        />
      )}
    </>
  );
};

export default ShareStackModal;
