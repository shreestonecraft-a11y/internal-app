import { useState, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, Plus, Filter, Package, Edit2, Trash2, X, ImageIcon, Loader2, ArrowUpDown, Upload, Download, AlertCircle, CheckSquare, ImagePlus, Lock, PackagePlus, Clock, ArrowUp, ArrowDown, History as HistoryIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import AppLayout from "@/components/layout/AppLayout";
import { StoneItem, BulkStoneInput, uploadStoneImage } from "@/lib/store";
import { useStones, useUpdateStone, useDeleteStone, useBulkAddStones, useBulkDeleteStones } from "@/lib/hooks/useStones";
import { useLocations } from "@/lib/hooks/useLocations";
import { useStoneLogs } from "@/lib/hooks/useLogs";
import { StockLog } from "@/lib/store";
import { parseSourceHint } from "@/lib/stockSource";
import RestockDialog from "@/components/RestockDialog";
import { parseSearchQuery } from "@/lib/searchQuery";
import { parseCsv, buildTemplateCsv } from "@/lib/csv";
import { toast } from "sonner";

async function compressImage(file: File, maxDim = 1200): Promise<File> {
  const dataUrl: string = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  const blob: Blob = await new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d")!.drawImage(img, 0, 0, w, h);
      c.toBlob(b => res(b!), "image/jpeg", 0.85);
    };
    img.onerror = () => res(file);
    img.src = dataUrl;
  });
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

function Thumb({ src, name, size = "h-12 w-12" }: { src?: string; name: string; size?: string }) {
  if (src) return <img src={src} alt={name} className={`${size} rounded-lg object-cover border border-border flex-shrink-0`} />;
  return (
    <div className={`${size} rounded-lg bg-secondary flex items-center justify-center flex-shrink-0`}>
      <ImageIcon className="h-5 w-5 text-muted-foreground" />
    </div>
  );
}

// Parse the leading numeric portion of a stock_log value (server writes e.g. "148 (invoice INV-1001)")
function parseLeadingNumber(s: string): number | null {
  const m = s?.match(/^-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : null;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function StoneHistory({ stoneId }: { stoneId: string }) {
  const { data: logs = [], isLoading } = useStoneLogs(stoneId, 100);

  // Show quantity events primarily; also surface creation event so the timeline starts somewhere.
  const events = useMemo(() => {
    return (logs as StockLog[]).filter(l => l.field === "quantity" || l.field === "created");
  }, [logs]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading history…
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="text-xs text-muted-foreground py-3">
        No stock movements yet. Once you restock, dispatch or return this item, its history appears here.
      </div>
    );
  }

  return (
    <div className="divide-y divide-border max-h-64 overflow-y-auto -mx-1 pr-1">
      {events.map(ev => {
        if (ev.field === "created") {
          return (
            <div key={ev.id} className="py-2.5 px-1 flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground mt-0.5">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground">Stone added</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {formatWhen(ev.timestamp)} · {ev.userName || "Unknown"}
                </p>
              </div>
            </div>
          );
        }

        const oldN = parseLeadingNumber(ev.oldValue);
        const newN = parseLeadingNumber(ev.newValue);
        const delta = oldN !== null && newN !== null ? newN - oldN : null;
        const isAdd = delta !== null && delta > 0;
        const isDeduct = delta !== null && delta < 0;
        const source = parseSourceHint(ev.newValue);

        return (
          <div key={ev.id} className="py-2.5 px-1 flex items-start gap-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full mt-0.5 ${
              isAdd ? "bg-emerald-100 text-emerald-700"
              : isDeduct ? "bg-red-100 text-red-700"
              : "bg-secondary text-muted-foreground"
            }`}>
              {isAdd ? <ArrowUp className="h-3.5 w-3.5" />
                : isDeduct ? <ArrowDown className="h-3.5 w-3.5" />
                : <Clock className="h-3.5 w-3.5" />}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {delta !== null ? (
                  <span className={`font-display font-bold text-sm ${isAdd ? "text-emerald-700" : isDeduct ? "text-red-700" : "text-foreground"}`}>
                    {isAdd ? "+" : ""}{delta}
                  </span>
                ) : (
                  <span className="text-sm font-semibold text-foreground">quantity change</span>
                )}
                {oldN !== null && newN !== null && (
                  <span className="text-xs text-muted-foreground">
                    {oldN} → <span className="font-semibold text-foreground">{newN}</span>
                  </span>
                )}
                {source && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    source.kind === "dispatch" ? "bg-red-50 text-red-700"
                    : "bg-emerald-50 text-emerald-700"
                  }`}>
                    {source.label}
                  </span>
                )}
                {!source && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">Manual</span>
                )}
              </div>
              {source?.note && <p className="text-xs text-foreground mt-0.5 break-words">{source.note}</p>}
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {formatWhen(ev.timestamp)} · {ev.userName || "Unknown"}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function InventoryPage() {
  const [searchParams] = useSearchParams();
  const { data: stones = [], isLoading } = useStones();
  const { data: locations = [] } = useLocations();
  const updateStone = useUpdateStone();
  const deleteStone = useDeleteStone();
  const bulkAdd = useBulkAddStones();
  const bulkDelete = useBulkDeleteStones();
  const csvFileRef = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<BulkStoneInput[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogTab, setDialogTab] = useState<"history" | "edit">("history");

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function selectAllVisible() {
    setSelected(new Set(filtered.map(s => s.id)));
  }
  function clearSelection() {
    setSelected(new Set());
  }
  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }
  function handleBulkDelete() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} item${ids.length === 1 ? "" : "s"}? This can't be undone.`)) return;
    bulkDelete.mutate(ids, {
      onSuccess: () => {
        toast.success(`${ids.length} item${ids.length === 1 ? "" : "s"} deleted`);
        exitSelectMode();
      },
      onError: (e) => toast.error(`Delete failed: ${(e as Error).message}`),
    });
  }
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [filterLoc, setFilterLoc] = useState(searchParams.get("location") || "all");
  const initialFilter = searchParams.get("filter");
  const [sortBy, setSortBy] = useState<"recent" | "name-asc" | "qty-asc" | "qty-desc" | "qty-low-only" | "qty-high-only" | "incomplete">(
    initialFilter === "lowStock" ? "qty-low-only"
      : initialFilter === "highStock" ? "qty-high-only"
      : initialFilter === "incomplete" ? "incomplete"
      : "recent"
  );
  const [restockItem, setRestockItem] = useState<StoneItem | null>(null);
  const [editItem, setEditItem] = useState<StoneItem | null>(null);
  const [editForm, setEditForm] = useState({ name: "", size: "", packing: "", quantity: "", location: "", notes: "", image: "" });
  const [editUploading, setEditUploading] = useState(false);
  const editFileRef = useRef<HTMLInputElement>(null);

  function openItem(s: StoneItem, tab: "history" | "edit" = "history") {
    setEditItem(s);
    setDialogTab(tab);
    setEditForm({ name: s.name, size: s.size, packing: s.packing, quantity: String(s.quantity), location: s.location, notes: s.notes, image: s.image ?? "" });
  }
  const openEdit = (s: StoneItem) => openItem(s, "edit");
  const openHistory = (s: StoneItem) => openItem(s, "history");
  function setEditField(key: string, val: string) { setEditForm(f => ({ ...f, [key]: val })); }

  async function handleEditImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { toast.error("Image too large (max 10MB)"); return; }
    setEditUploading(true);
    try {
      const compressed = await compressImage(f);
      const url = await uploadStoneImage(compressed);
      setEditField("image", url);
      toast.success("Image uploaded");
    } catch (err) {
      toast.error(`Upload failed: ${(err as Error).message}`);
    } finally {
      setEditUploading(false);
    }
  }

  const parsed = useMemo(() => parseSearchQuery(search), [search]);

  const filtered = useMemo(() => {
    let res = stones.filter(s => s.status === "active");
    if (parsed.min !== null) res = res.filter(s => s.quantity >= parsed.min!);
    if (parsed.text) {
      const q = parsed.text.toLowerCase();
      res = res.filter(s =>
        s.name.toLowerCase().includes(q) || s.size.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q)
      );
    }
    if (filterLoc !== "all") res = res.filter(s => s.location === filterLoc);

    // Quantity / completeness filters
    if (sortBy === "qty-low-only") res = res.filter(s => s.quantity <= 5);
    if (sortBy === "qty-high-only") res = res.filter(s => s.quantity >= 100);
    if (sortBy === "incomplete") res = res.filter(s => !s.size || !s.packing);

    // Sorting
    const sorted = [...res];
    if (sortBy === "name-asc") sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === "qty-asc") sorted.sort((a, b) => a.quantity - b.quantity);
    else if (sortBy === "qty-desc") sorted.sort((a, b) => b.quantity - a.quantity);
    return sorted;
  }, [stones, parsed, filterLoc, sortBy]);

  function handleEditSave() {
    if (!editItem) return;
    if (!editForm.name.trim()) { toast.error("Stone name is required"); return; }
    if (!editForm.location) { toast.error("Select a location"); return; }
    // Guardrail: quantity is intentionally NOT included here.
    // Stock can only change via Restock (add), Dispatch Notes (deduct) or Return Slips (add back).
    updateStone.mutate({
      id: editItem.id,
      updates: {
        name: editForm.name.trim(),
        size: editForm.size.trim(),
        packing: editForm.packing.trim(),
        location: editForm.location,
        notes: editForm.notes.trim(),
        image: editForm.image || undefined,
      },
    }, {
      onSuccess: () => { setEditItem(null); toast.success("Stone updated"); },
      onError: (e) => toast.error(`Update failed: ${(e as Error).message}`),
    });
  }

  function handleDelete(id: string) {
    deleteStone.mutate(id, {
      onSuccess: () => toast.success("Item deleted"),
      onError: (e) => toast.error(`Delete failed: ${(e as Error).message}`),
    });
  }

  function downloadTemplate() {
    const csv = buildTemplateCsv();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stone-inventory-template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      const errs: string[] = [];
      const rows: BulkStoneInput[] = parsed.map((r, i) => {
        const rowNum = i + 2;
        const qtyRaw = r["Quantity"] ?? "";
        const qty = qtyRaw === "" ? 0 : parseInt(qtyRaw, 10);
        if (qtyRaw !== "" && isNaN(qty)) errs.push(`Row ${rowNum}: Quantity "${qtyRaw}" is not a number`);
        return {
          name: r["Stone Name"] ?? "",
          size: r["Size"] ?? "",
          packing: r["Packing"] ?? "",
          quantity: isNaN(qty) ? 0 : qty,
          location: r["Location"] ?? "",
          notes: r["Notes"] ?? "",
        };
      });
      if (parsed.length === 0) errs.push("CSV is empty or has no data rows");
      setImportRows(rows);
      setImportErrors(errs);
    } catch (err) {
      toast.error(`Failed to read CSV: ${(err as Error).message}`);
      setImportRows([]);
      setImportErrors([]);
    } finally {
      if (csvFileRef.current) csvFileRef.current.value = "";
    }
  }

  function handleConfirmImport() {
    if (importRows.length === 0) return;
    bulkAdd.mutate(importRows, {
      onSuccess: ({ inserted, errors }) => {
        if (inserted > 0) toast.success(`Imported ${inserted} item${inserted === 1 ? "" : "s"}`);
        if (errors.length) {
          setImportErrors(errors);
          toast.error(`${errors.length} row${errors.length === 1 ? "" : "s"} failed — see details`);
        } else {
          setImportOpen(false);
          setImportRows([]);
          setImportErrors([]);
          setImportFileName("");
        }
      },
      onError: (e) => toast.error(`Import failed: ${(e as Error).message}`),
    });
  }

  function resetImport() {
    setImportRows([]);
    setImportErrors([]);
    setImportFileName("");
    if (csvFileRef.current) csvFileRef.current.value = "";
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="px-4 md:px-8 lg:px-10 py-6 max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-display text-xl md:text-2xl font-bold text-foreground">Inventory</h1>
          <div className="flex items-center gap-2">
            {!selectMode && (
              <>
                <Button onClick={() => setImportOpen(true)} variant="outline" className="rounded-xl" size="sm">
                  <Upload className="h-4 w-4 mr-1" />Import
                </Button>
                <Button asChild className="bg-accent text-accent-foreground hover:bg-accent/90 rounded-xl" size="sm">
                  <Link to="/add"><Plus className="h-4 w-4 mr-1" />Add</Link>
                </Button>
              </>
            )}
          </div>
        </div>

        {selectMode && (
          <div className="sticky top-0 z-20 -mx-4 md:-mx-8 lg:-mx-10 px-4 md:px-8 lg:px-10 py-2.5 mb-4 bg-card border-b border-border flex items-center gap-2 shadow-sm">
            <button onClick={exitSelectMode} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground">
              <X className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-foreground flex-1">
              {selected.size > 0 ? `${selected.size} selected` : "Select items"}
            </span>
            {selected.size < filtered.length ? (
              <Button onClick={selectAllVisible} size="sm" variant="ghost" className="rounded-lg text-xs h-8">Select all</Button>
            ) : selected.size > 0 ? (
              <Button onClick={clearSelection} size="sm" variant="ghost" className="rounded-lg text-xs h-8">Clear</Button>
            ) : null}
            <Button
              onClick={handleBulkDelete}
              disabled={selected.size === 0 || bulkDelete.isPending}
              size="sm"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-lg h-8"
            >
              {bulkDelete.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Trash2 className="h-3.5 w-3.5 mr-1" />}
              Delete
            </Button>
          </div>
        )}

        {/* Search & Filter */}
        <div className="space-y-3 mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder='Search e.g. "mint" or "100sft" for ≥100 stock'
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-10 rounded-xl bg-card border-border"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Select value={filterLoc} onValueChange={setFilterLoc}>
              <SelectTrigger className="w-40 rounded-xl text-xs h-9 flex-shrink-0"><Filter className="h-3 w-3 mr-1" /><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Locations</SelectItem>
                {locations.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="w-44 rounded-xl text-xs h-9 flex-shrink-0"><ArrowUpDown className="h-3 w-3 mr-1" /><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Recently added</SelectItem>
                <SelectItem value="name-asc">Name: A → Z</SelectItem>
                <SelectItem value="qty-asc">Quantity: Low → High</SelectItem>
                <SelectItem value="qty-desc">Quantity: High → Low</SelectItem>
                <SelectItem value="qty-high-only">Show 100+ stock only</SelectItem>
                <SelectItem value="qty-low-only">Show low stock only (≤5)</SelectItem>
                <SelectItem value="incomplete">Show incomplete (missing size/packing)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center gap-2 mb-3">
          <p className="text-xs text-muted-foreground">{filtered.length} items</p>
          {!selectMode && filtered.length > 0 && (
            <button
              onClick={() => setSelectMode(true)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            >
              <CheckSquare className="h-3 w-3" />Select
            </button>
          )}
          {parsed.min !== null && (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-accent/10 text-accent font-semibold">
              ≥ {parsed.min} sft
              <button onClick={() => setSearch(parsed.text)} className="hover:opacity-70"><X className="h-3 w-3" /></button>
            </span>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="glass-card rounded-xl p-10 text-center">
            <Package className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No items found.</p>
            <Button asChild className="mt-4 bg-accent text-accent-foreground rounded-xl" size="sm">
              <Link to="/add">Add Stone</Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block glass-card rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/50">
                    {selectMode && (
                      <th className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={filtered.length > 0 && selected.size === filtered.length}
                          ref={el => { if (el) el.indeterminate = selected.size > 0 && selected.size < filtered.length; }}
                          onChange={() => selected.size === filtered.length ? clearSelection() : selectAllVisible()}
                          className="h-4 w-4 rounded border-border accent-accent cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="text-left px-4 py-3 font-semibold text-muted-foreground w-16"></th>
                    <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Stone</th>
                    <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Size</th>
                    <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Packing</th>
                    <th className="text-right px-4 py-3 font-semibold text-muted-foreground">Qty</th>
                    <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Location</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map(s => (
                    <tr
                      key={s.id}
                      className={`transition-colors group cursor-pointer ${selected.has(s.id) ? "bg-accent/5" : "hover:bg-secondary/30"}`}
                      onClick={() => selectMode ? toggleSelect(s.id) : openHistory(s)}
                    >
                      {selectMode && (
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selected.has(s.id)}
                            onChange={() => toggleSelect(s.id)}
                            onClick={e => e.stopPropagation()}
                            className="h-4 w-4 rounded border-border accent-accent cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-4 py-2"><Thumb src={s.image} name={s.name} /></td>
                      <td className="px-4 py-3 font-semibold text-foreground">{s.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{s.size}</td>
                      <td className="px-4 py-3 text-muted-foreground">{s.packing}</td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`text-sm font-display font-bold ${s.quantity <= 5 ? "text-destructive" : "text-foreground"}`}
                          title="Quantity changes only via Restock, Dispatch or Return Slip"
                        >
                          {s.quantity}
                        </span>
                      </td>
                      <td className="px-4 py-3"><span className="text-xs px-2 py-1 rounded-full bg-secondary text-muted-foreground">{s.location}</span></td>
                      <td className="px-4 py-3">
                        {!selectMode && (
                          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={e => { e.stopPropagation(); setRestockItem(s); }} title="Restock" aria-label={`Restock ${s.name}`} className="p-1.5 rounded-lg hover:bg-emerald-50 text-muted-foreground hover:text-emerald-700"><PackagePlus className="h-3.5 w-3.5" /></button>
                            <button onClick={e => { e.stopPropagation(); openEdit(s); }} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground"><Edit2 className="h-3.5 w-3.5" /></button>
                            <button onClick={e => { e.stopPropagation(); handleDelete(s.id); }} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-2">
              {filtered.map(s => (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  className={`glass-card rounded-xl p-3 flex gap-3 transition-colors cursor-pointer ${selected.has(s.id) ? "ring-2 ring-accent bg-accent/5" : ""}`}
                  onClick={() => selectMode ? toggleSelect(s.id) : openHistory(s)}
                >
                  {selectMode && (
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        checked={selected.has(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        onClick={e => e.stopPropagation()}
                        className="h-5 w-5 rounded border-border accent-accent cursor-pointer"
                      />
                    </div>
                  )}
                  <Thumb src={s.image} name={s.name} size="h-16 w-16" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground text-sm truncate">{s.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{s.size} · {s.packing}</p>
                      </div>
                      {!selectMode && (
                        <div className="flex items-center gap-1 -mr-1">
                          <button onClick={e => { e.stopPropagation(); setRestockItem(s); }} aria-label={`Restock ${s.name}`} className="p-1.5 text-emerald-700">
                            <PackagePlus className="h-4 w-4" />
                          </button>
                          <button onClick={e => { e.stopPropagation(); openEdit(s); }} className="p-1.5 text-muted-foreground">
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={e => { e.stopPropagation(); if (window.confirm(`Delete ${s.name}? This can't be undone.`)) handleDelete(s.id); }}
                            className="p-1.5 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">{s.location}</span>
                      <span
                        className={`text-base font-display font-bold ${s.quantity <= 5 ? "text-destructive" : "text-foreground"}`}
                        title="Quantity changes only via Restock, Dispatch or Return Slip"
                      >
                        Qty: {s.quantity}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Item Dialog — History (default) + Edit tabs */}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) setEditItem(null); }}>
        <DialogContent className="rounded-2xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display truncate">{editItem?.name ?? "Item"}</DialogTitle>
          </DialogHeader>
          {editItem && (
            <Tabs value={dialogTab} onValueChange={(v) => setDialogTab(v as "history" | "edit")} className="w-full">
              <TabsList className="grid w-full grid-cols-2 rounded-xl h-10 mb-4">
                <TabsTrigger value="history" className="rounded-lg gap-1.5">
                  <HistoryIcon className="h-3.5 w-3.5" /> History
                </TabsTrigger>
                <TabsTrigger value="edit" className="rounded-lg gap-1.5">
                  <Edit2 className="h-3.5 w-3.5" /> Edit
                </TabsTrigger>
              </TabsList>

              {/* History tab */}
              <TabsContent value="history" className="mt-0 space-y-4">
                <div className="flex items-center gap-3 p-3 rounded-xl border border-border bg-card">
                  <Thumb src={editItem.image} name={editItem.name} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">{editItem.size}{editItem.packing ? ` · ${editItem.packing}` : ""} · {editItem.location}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Current stock</p>
                  </div>
                  <span className={`font-display font-bold text-xl ${editItem.quantity <= 5 ? "text-destructive" : "text-foreground"}`}>{editItem.quantity}</span>
                </div>
                <div>
                  <Label className="text-xs font-semibold text-muted-foreground mb-2 block">
                    Movements
                  </Label>
                  <div className="rounded-xl border border-border bg-card p-2">
                    <StoneHistory stoneId={editItem.id} />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setEditItem(null)} className="rounded-xl">Close</Button>
                  <Button variant="outline" onClick={() => setDialogTab("edit")} className="rounded-xl">
                    <Edit2 className="h-4 w-4 mr-1.5" /> Edit item
                  </Button>
                  <Button onClick={() => setRestockItem(editItem)} className="rounded-xl bg-accent text-accent-foreground hover:bg-accent/90">
                    <PackagePlus className="h-4 w-4 mr-1.5" /> Restock
                  </Button>
                </div>
              </TabsContent>

              {/* Edit tab */}
              <TabsContent value="edit" className="mt-0 space-y-5">
              {/* Image */}
              <div>
                <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Stone Image</Label>
                <input ref={editFileRef} type="file" accept="image/*" className="hidden" onChange={handleEditImage} />
                {editForm.image ? (
                  <div className="relative w-40 h-40 rounded-xl overflow-hidden border border-border">
                    <img src={editForm.image} alt="preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setEditField("image", "")}
                      className="absolute top-1 right-1 h-7 w-7 rounded-full bg-black/70 text-white flex items-center justify-center"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => editFileRef.current?.click()}
                    disabled={editUploading}
                    className="w-40 h-40 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-2 text-muted-foreground hover:bg-secondary/50 hover:border-accent transition disabled:opacity-50"
                  >
                    {editUploading ? (
                      <><Loader2 className="h-7 w-7 animate-spin" /><span className="text-xs font-medium">Uploading…</span></>
                    ) : (
                      <><ImagePlus className="h-7 w-7" /><span className="text-xs font-medium">Upload Image</span></>
                    )}
                  </button>
                )}
              </div>

              <div>
                <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Stone Name *</Label>
                <Input value={editForm.name} onChange={e => setEditField("name", e.target.value)} placeholder="e.g. Mint Sandstone" className="rounded-xl" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Size</Label>
                  <Input value={editForm.size} onChange={e => setEditField("size", e.target.value)} placeholder="e.g. 24x24" className="rounded-xl" />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Packing</Label>
                  <Input value={editForm.packing} onChange={e => setEditField("packing", e.target.value)} placeholder="e.g. 10 Sqft/box" className="rounded-xl" />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block flex items-center gap-1.5">
                  Quantity
                  <Lock className="h-3 w-3 text-muted-foreground" />
                </Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={editForm.quantity}
                  readOnly
                  disabled
                  className="rounded-xl bg-secondary/60 cursor-not-allowed text-muted-foreground"
                />
                <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                  New stock arrived? <button type="button" onClick={() => setRestockItem(editItem)} className="font-semibold text-emerald-600 underline">Restock</button> this item. Otherwise quantity only changes through a <span className="font-semibold text-foreground">Dispatch Note</span> (deduct) or <span className="font-semibold text-emerald-600">Return Slip</span> (add back), both under <span className="font-semibold text-foreground">Invoices</span>.
                </p>
              </div>

              <div>
                <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Location *</Label>
                <Select value={editForm.location} onValueChange={v => setEditField("location", v)}>
                  <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select location" /></SelectTrigger>
                  <SelectContent>
                    {locations.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Notes</Label>
                <Textarea value={editForm.notes} onChange={e => setEditField("notes", e.target.value)} placeholder="Optional remarks" className="rounded-xl min-h-[80px]" />
              </div>

              <div className="flex gap-3 pt-2">
                <Button onClick={handleEditSave} disabled={updateStone.isPending || editUploading} className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90 rounded-xl">
                  {updateStone.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}Save Changes
                </Button>
                <Button variant="outline" onClick={() => setDialogTab("history")} className="rounded-xl">Cancel</Button>
              </div>
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      <RestockDialog
        stone={restockItem}
        onClose={() => setRestockItem(null)}
        // The item dialog holds a snapshot — keep its quantity in step.
        onRestocked={(id, quantity) => {
          setEditItem(prev => prev?.id === id ? { ...prev, quantity } : prev);
          setEditForm(f => editItem?.id === id ? { ...f, quantity: String(quantity) } : f);
        }}
      />

      {/* CSV Import Dialog */}
      <Dialog open={importOpen} onOpenChange={(o) => { if (!o) { setImportOpen(false); resetImport(); } }}>
        <DialogContent className="rounded-2xl max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Import from CSV</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl bg-secondary/50 p-3 text-xs text-muted-foreground space-y-2">
              <p>1. Download the template, fill it in Excel or Google Sheets, then save as CSV.</p>
              <p>2. Required column: <span className="font-mono font-semibold text-foreground">Stone Name</span>. Optional: Size, Packing, Quantity, Location, Notes.</p>
              <p>3. Location must match one in Settings (Showroom, Godown, etc.) or be left blank.</p>
              <Button onClick={downloadTemplate} variant="outline" size="sm" className="rounded-lg mt-1">
                <Download className="h-3.5 w-3.5 mr-1" />Download template
              </Button>
            </div>

            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleCsvFile}
            />
            <Button
              onClick={() => csvFileRef.current?.click()}
              variant="outline"
              className="w-full rounded-xl border-dashed"
            >
              <Upload className="h-4 w-4 mr-2" />
              {importFileName ? `Replace: ${importFileName}` : "Choose CSV file"}
            </Button>

            {importErrors.length > 0 && (
              <div className="rounded-xl bg-destructive/10 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-destructive">
                  <AlertCircle className="h-3.5 w-3.5" />{importErrors.length} issue{importErrors.length === 1 ? "" : "s"}
                </div>
                <ul className="list-disc list-inside text-destructive/90 space-y-0.5 max-h-32 overflow-y-auto">
                  {importErrors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </div>
            )}

            {importRows.length > 0 && (
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="bg-secondary/50 px-3 py-2 text-xs font-semibold text-muted-foreground flex justify-between">
                  <span>Preview ({importRows.length} row{importRows.length === 1 ? "" : "s"})</span>
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-card border-b border-border">
                      <tr>
                        <th className="text-left px-2 py-1.5 font-semibold">Name</th>
                        <th className="text-left px-2 py-1.5 font-semibold">Size</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Qty</th>
                        <th className="text-left px-2 py-1.5 font-semibold">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {importRows.slice(0, 50).map((r, i) => (
                        <tr key={i}>
                          <td className="px-2 py-1.5 truncate max-w-[140px]">{r.name || <span className="text-destructive">(empty)</span>}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{r.size}</td>
                          <td className="px-2 py-1.5 text-right">{r.quantity}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{r.location}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importRows.length > 50 && (
                    <p className="text-[11px] text-muted-foreground text-center py-2">…and {importRows.length - 50} more</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                onClick={handleConfirmImport}
                disabled={importRows.length === 0 || bulkAdd.isPending}
                className="flex-1 bg-accent text-accent-foreground rounded-xl"
              >
                {bulkAdd.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                Import {importRows.length > 0 ? `${importRows.length} item${importRows.length === 1 ? "" : "s"}` : ""}
              </Button>
              <Button variant="outline" onClick={() => { setImportOpen(false); resetImport(); }} className="rounded-xl">Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
