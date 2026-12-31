import { useEffect, useState } from "react";
import { Loader2, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRestockStone } from "@/lib/hooks/useStones";
import type { StoneItem } from "@/lib/store";

interface Props {
  stone: StoneItem | null;
  onClose: () => void;
  onRestocked?: (stoneId: string, newQuantity: number) => void;
}

export default function RestockDialog({ stone, onClose, onRestocked }: Props) {
  const restock = useRestockStone();
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => { setQty(""); setNote(""); }, [stone?.id]);

  const amount = /^\d+$/.test(qty) ? Number(qty) : 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stone || restock.isPending) return;
    if (amount <= 0) { toast.error("Enter a whole number greater than 0"); return; }
    restock.mutate({ id: stone.id, quantity: amount, note: note.trim() }, {
      onSuccess: (newQuantity) => {
        toast.success(`${stone.name}: +${amount} added · stock ${newQuantity}`);
        onRestocked?.(stone.id, newQuantity);
        onClose();
      },
      onError: (err) => toast.error(`Restock failed: ${(err as Error).message}`),
    });
  }

  return (
    <Dialog open={!!stone} onOpenChange={(o) => { if (!o && !restock.isPending) onClose(); }}>
      <DialogContent className="rounded-2xl max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display pr-6">Restock {stone?.name}</DialogTitle>
          <DialogDescription>
            {[stone?.size, stone?.packing, stone?.location].filter(Boolean).join(" · ") || "Add newly received stock"}
          </DialogDescription>
        </DialogHeader>
        {stone && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="restock-qty" className="text-xs font-semibold text-muted-foreground mb-1.5 block">Quantity received *</Label>
              <Input
                id="restock-qty"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                autoFocus
                value={qty}
                onChange={e => setQty(e.target.value)}
                placeholder="0"
                className="rounded-xl text-lg font-bold"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-secondary/50 px-3 py-2.5 text-sm">
              <span className="text-muted-foreground">Stock after restock</span>
              <span className="font-display font-bold text-foreground">
                {stone.quantity}{amount > 0 && <> → <span className="text-emerald-700">{stone.quantity + amount}</span></>}
              </span>
            </div>
            <div>
              <Label htmlFor="restock-note" className="text-xs font-semibold text-muted-foreground mb-1.5 block">Note (optional)</Label>
              <Input
                id="restock-note"
                value={note}
                maxLength={120}
                onChange={e => setNote(e.target.value)}
                placeholder="e.g. supplier or lorry number"
                className="rounded-xl"
              />
            </div>
            <div className="flex gap-3 pt-1">
              <Button type="submit" disabled={amount <= 0 || restock.isPending} className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90 rounded-xl">
                {restock.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PackagePlus className="h-4 w-4 mr-2" />}
                Add stock
              </Button>
              <Button type="button" variant="outline" onClick={onClose} disabled={restock.isPending} className="rounded-xl">Cancel</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
