import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { CRM_API_URL, crmFetchJson } from '@/lib/crmFetch';
import {
  PRODUCT_BADGE_PRESETS,
  PRODUCT_LAYOUTS,
  defaultCategoryForm,
  defaultProductForm,
  defaultCatalogArtOnly,
  resolveCatalogPricePlace,
  resolveCatalogShowTitle,
  resolveCrmMediaUrl,
} from '@/lib/catalogPresets';
import {
  deleteCategory,
  deleteFlavor,
  deleteProduct,
  listCategories,
  listProducts,
  saveCategory,
  saveProduct,
  uploadCatalogImage,
  upsertFlavor,
} from '@/lib/catalogApi';
import { Chip, Field, Section } from '@/pages/push/pushFormUi';
import {
  CategoryGridCard,
  CategoryPreviewPanel,
  ProductGridCard,
  ProductPreviewPanel,
} from '@/pages/catalog/CatalogVisual';
import {
  FlavorGradientPickers,
  RgbTripletField,
} from '@/pages/catalog/CatalogColorFields';

function TierInputs({ title, hint, values, onChange, suffix = 'zł' }) {
  const fields = [
    { key: 'qty1', label: '1 шт.' },
    { key: 'qty2', label: '2 шт.' },
    { key: 'qty3', label: '3 шт.' },
    { key: 'qty5', label: '5+ шт.' },
  ];

  return (
    <div className="space-y-2">
      <div>
        <div className="text-[12px] font-medium text-foreground">{title}</div>
        {hint ? (
          <p className="mt-0.5 text-[11px] text-muted-2">{hint}</p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {fields.map((field) => (
          <label key={field.key} className="block text-[11px] text-muted-2">
            {field.label}
            <Input
              type="number"
              min="0"
              step="1"
              className="mt-1"
              value={Number(values?.[field.key] ?? 0)}
              onChange={(e) =>
                onChange({
                  ...values,
                  [field.key]: Number(e.target.value || 0),
                })
              }
            />
            <span className="mt-0.5 block text-[10px] text-muted-2">{suffix}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function SmartPricingPanel({ open, onOpenChange }) {
  const [settings, setSettings] = useState(null);
  const [exampleBase, setExampleBase] = useState(60);

  const { isLoading, isError, refetch } = useQuery({
    queryKey: ['crm-smart-pricing'],
    enabled: open,
    queryFn: async () => {
      const data = await crmFetchJson('/crm/settings/smart-pricing');
      setSettings(data.settings);
      return data.settings;
    },
  });

  const saveMut = useMutation({
    mutationFn: () =>
      crmFetchJson('/crm/settings/smart-pricing', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      }),
    onSuccess: (data) => {
      setSettings(data.settings);
      toast({ title: 'Смарт-цены сохранены' });
      refetch();
      onOpenChange?.(false);
    },
    onError: (e) =>
      toast({
        variant: 'destructive',
        title: 'Не удалось сохранить',
        description: String(e.message || e),
      }),
  });

  const preview = (discount) =>
    Math.max(0, Number(exampleBase || 0) - Number(discount || 0)).toFixed(0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Смарт-цены</DialogTitle>
        </DialogHeader>

        {isLoading || !settings ? (
          <p className="text-[13px] text-muted-2">Загружаем смарт-цены…</p>
        ) : isError ? (
          <p className="text-[13px] text-red-400">Не удалось загрузить смарт-цены</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="max-w-xl text-[12px] leading-relaxed text-muted-foreground">
                Для жидкостей и одноразок — скидка от базовой цены товара в каталоге.
                Пример: база {exampleBase} zł → 1 шт. {preview(settings.liquidDiscounts.qty1)} zł,
                2 шт. {preview(settings.liquidDiscounts.qty2)} zł, 3 шт.{' '}
                {preview(settings.liquidDiscounts.qty3)} zł, 5+ шт.{' '}
                {preview(settings.liquidDiscounts.qty5)} zł. Картриджи — фиксированная цена за
                штуку.
              </p>
              <label className="text-[11px] text-muted-2">
                Пример базы, zł
                <Input
                  type="number"
                  min="1"
                  className="mt-1 w-24"
                  value={exampleBase}
                  onChange={(e) => setExampleBase(Number(e.target.value || 0))}
                />
              </label>
            </div>

            <TierInputs
              title="Жидкости — скидка от базы"
              hint="Сколько zł вычитается из цены каталога"
              values={settings.liquidDiscounts}
              onChange={(liquidDiscounts) =>
                setSettings((s) => ({ ...s, liquidDiscounts }))
              }
              suffix="zł скидки"
            />
            <TierInputs
              title="Одноразки — скидка от базы"
              values={settings.disposableDiscounts}
              onChange={(disposableDiscounts) =>
                setSettings((s) => ({ ...s, disposableDiscounts }))
              }
              suffix="zł скидки"
            />
            <TierInputs
              title="Картриджи — цена за штуку"
              hint="Абсолютная цена, не скидка"
              values={settings.cartridgePrices}
              onChange={(cartridgePrices) =>
                setSettings((s) => ({ ...s, cartridgePrices }))
              }
              suffix="zł / шт."
            />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)}>
            Закрыть
          </Button>
          <Button
            disabled={saveMut.isPending || !settings}
            onClick={() => saveMut.mutate()}
          >
            {saveMut.isPending ? 'Сохраняем…' : 'Сохранить смарт-цены'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImageUrlField({ label, value, onChange, compact, replaceLabel }) {
  const [uploading, setUploading] = useState(false);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadCatalogImage(file);
      onChange(url);
      toast({ title: 'Загружено' });
    } catch (err) {
      const msg = String(err?.message || err);
      const hint =
        msg.includes('413') || msg.includes('FILE_TOO_LARGE')
          ? 'Файл слишком большой. Попробуйте PNG/WebP до ~8 МБ или уменьшите разрешение.'
          : msg;
      toast({
        variant: 'destructive',
        title: 'Ошибка загрузки',
        description: hint,
      });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <Field label={label}>
      <div
        className={cn(
          'relative overflow-hidden rounded-xl border border-dashed border-border bg-[hsl(232_22%_8%)]',
          compact ? 'p-2' : 'p-3'
        )}
      >
        {value ? (
          <img
            src={resolveCrmMediaUrl(value)}
            alt=""
            className={cn(
              'w-full rounded-lg object-contain bg-black/30',
              compact ? 'max-h-28' : 'max-h-36'
            )}
          />
        ) : (
          <div className={cn('flex items-center justify-center text-[12px] text-muted-2', compact ? 'h-20' : 'h-28')}>
            Нет изображения
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="URL"
            className="h-8 flex-1 font-mono text-[11px]"
          />
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] hover:bg-muted/30">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? '…' : replaceLabel || 'Файл'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} />
          </label>
        </div>
      </div>
    </Field>
  );
}

function CategoryEditorDialog({ open, onOpenChange, initial, onSaved }) {
  const [form, setForm] = useState(defaultCategoryForm());

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setForm({
        title: initial.title || '',
        key: initial.key || '',
        badgeText: initial.badgeText || '',
        badgeSide: initial.badgeSide === 'right' ? 'right' : 'left',
        showOverlay: !!initial.showOverlay,
        classCardDuck: initial.classCardDuck || 'cardImageLeft',
        titleClass: initial.titleClass || 'cardTitle',
        cardBgUrl: initial.cardBgUrl || '',
        cardDuckUrl: initial.cardDuckUrl || '',
        cardImageUrl: initial.cardImageUrlRu || initial.cardImageUrl || '',
        cardImageUrlRu: initial.cardImageUrlRu || initial.cardImageUrl || '',
        cardImageUrlPl: initial.cardImageUrlPl || '',
        cardImageDirect: !!initial.cardImageDirect,
        cardShowTitle: initial.cardShowTitle !== false,
        sortOrder: Number(initial.sortOrder || 0),
        isActive: initial.isActive !== false,
      });
    } else {
      setForm(defaultCategoryForm());
    }
  }, [open, initial]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const saveMut = useMutation({
    mutationFn: () => saveCategory(initial?._id, form),
    onSuccess: () => {
      toast({ title: initial ? 'Категория сохранена' : 'Категория создана' });
      onSaved();
      onOpenChange(false);
    },
    onError: (e) =>
      toast({ variant: 'destructive', title: 'Ошибка', description: String(e.message) }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? 'Категория' : 'Новая категория'}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 py-2 lg:grid-cols-2">
          <CategoryPreviewPanel form={form} />

          <div className="space-y-4">
            <Field label="Название">
              <Input value={form.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            {!initial && (
              <Field label="Key (опционально)">
                <Input value={form.key} onChange={(e) => set({ key: e.target.value })} />
              </Field>
            )}

            <ImageUrlField
              label="Фото карточки RU"
              value={form.cardImageUrlRu || form.cardImageUrl}
              onChange={(v) =>
                set({
                  cardImageUrl: v,
                  cardImageUrlRu: v,
                  cardImageDirect: Boolean(String(v || form.cardImageUrlPl || '').trim()),
                })
              }
              compact
              replaceLabel="Заменить фото"
            />
            <ImageUrlField
              label="Фото карточки PL"
              value={form.cardImageUrlPl}
              onChange={(v) =>
                set({
                  cardImageUrlPl: v,
                  cardImageDirect: Boolean(
                    String(v || form.cardImageUrlRu || form.cardImageUrl || '').trim()
                  ),
                })
              }
              compact
              replaceLabel="Заменить фото"
            />
            <p className="text-[11px] text-muted-2">
              Если PL-фото не загружено, польская версия магазина покажет RU.
            </p>
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <div>
                <div className="text-[13px]">Писать название на карточке</div>
                <p className="text-[11px] text-muted-2">
                  Выключите, если название уже есть на фото.
                </p>
              </div>
              <Switch
                checked={form.cardShowTitle !== false}
                onCheckedChange={(v) => set({ cardShowTitle: v })}
              />
            </div>

            <Field label="Плашка">
              <Input value={form.badgeText} onChange={(e) => set({ badgeText: e.target.value })} />
            </Field>
            <div className="flex gap-2">
              <Chip active={form.badgeSide === 'left'} onClick={() => set({ badgeSide: 'left' })}>Слева</Chip>
              <Chip active={form.badgeSide === 'right'} onClick={() => set({ badgeSide: 'right' })}>Справа</Chip>
            </div>

            <Field label="Порядок">
              <Input type="number" value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} />
            </Field>
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <span className="text-[13px]">В магазине</span>
              <Switch checked={form.isActive} onCheckedChange={(v) => set({ isActive: v })} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending || !form.title.trim()}>
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FLAVOR_TASTE_OPTIONS = [
  { value: 'sweet', label: 'Сладкое' },
  { value: 'sour', label: 'Кислое' },
];

const FLAVOR_COOLING_OPTIONS = [
  { value: 'ice', label: 'С холодком' },
  { value: 'no_ice', label: 'Без холодка' },
];

function FlavorFilterTags({ tasteTag, coolingTag, onChange, disabled }) {
  const toggleTaste = (value) => {
    onChange({
      tasteTag: tasteTag === value ? '' : value,
      coolingTag,
    });
  };
  const toggleCooling = (value) => {
    onChange({
      tasteTag,
      coolingTag: coolingTag === value ? '' : value,
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {FLAVOR_TASTE_OPTIONS.map((opt) => (
          <Chip
            key={opt.value}
            active={tasteTag === opt.value}
            onClick={() => !disabled && toggleTaste(opt.value)}
          >
            {opt.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {FLAVOR_COOLING_OPTIONS.map((opt) => (
          <Chip
            key={opt.value}
            active={coolingTag === opt.value}
            onClick={() => !disabled && toggleCooling(opt.value)}
          >
            {opt.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function ProductEditorDialog({ open, onOpenChange, initial, categories, onSaved }) {
  const [form, setForm] = useState(defaultProductForm());
  const [flavors, setFlavors] = useState([]);
  const [newFlavor, setNewFlavor] = useState({
    label: '',
    gradient0: '#1a1a2e',
    gradient1: '#4a4a6a',
    tasteTag: '',
    coolingTag: '',
  });
  const [savingFlavorId, setSavingFlavorId] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setForm({
        categoryKey: initial.categoryKey || '',
        productKey: initial.productKey || '',
        title1: initial.title1 || '',
        title2: initial.title2 || '',
        titleModal: initial.titleModal || '',
        price: Number(initial.price || 0),
        cardBgUrl: initial.cardBgUrl || '',
        cardDuckUrl: initial.cardDuckUrl || '',
        catalogArtOnly: defaultCatalogArtOnly(initial),
        catalogArtUrl: initial.catalogArtUrl || '',
        cardShowTitle: resolveCatalogShowTitle(initial),
        cardPricePlace: initial.cardPricePlace || resolveCatalogPricePlace(initial),
        orderImgUrl: initial.orderImgUrl || '',
        checkoutImgUrl: initial.checkoutImgUrl || '',
        classCardDuck: initial.classCardDuck || '',
        classActions: initial.classActions || '',
        classNewBadge: initial.classNewBadge || '',
        newBadge: initial.newBadge || '',
        accentColor: initial.accentColor || '',
        sortOrder: Number(initial.sortOrder || 0),
        isActive: initial.isActive !== false,
      });
      setFlavors(Array.isArray(initial.flavors) ? initial.flavors : []);
    } else {
      setForm({ ...defaultProductForm(), categoryKey: categories[0]?.key || '' });
      setFlavors([]);
    }
  }, [open, initial, categories]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const saveMut = useMutation({
    mutationFn: () => saveProduct(initial?._id, form),
    onSuccess: () => {
      toast({ title: 'Товар сохранён' });
      onSaved();
      onOpenChange(false);
    },
    onError: (e) =>
      toast({ variant: 'destructive', title: 'Ошибка', description: String(e.message) }),
  });

  const flavorMut = useMutation({
    mutationFn: () =>
      upsertFlavor(initial._id, {
        label: newFlavor.label.trim(),
        gradient: [newFlavor.gradient0, newFlavor.gradient1],
        tasteTag: newFlavor.tasteTag || '',
        coolingTag: newFlavor.coolingTag || '',
        isActive: true,
      }),
    onSuccess: (product) => {
      setFlavors(product.flavors || []);
      setNewFlavor({
        label: '',
        gradient0: '#1a1a2e',
        gradient1: '#4a4a6a',
        tasteTag: '',
        coolingTag: '',
      });
      onSaved();
    },
  });

  const removeFlavorMut = useMutation({
    mutationFn: (flavorId) => deleteFlavor(initial._id, flavorId),
    onSuccess: (product) => {
      setFlavors(product.flavors || []);
      onSaved();
    },
  });

  const updateFlavorTags = async (flavor, patch) => {
    const flavorId = String(flavor?._id || '');
    if (!initial?._id || !flavorId) return;
    setSavingFlavorId(flavorId);
    try {
      const gradient =
        Array.isArray(flavor.gradient) && flavor.gradient.length === 2
          ? flavor.gradient.map((color) => String(color || "").trim())
          : ["#1a1a2e", "#4a4a6a"];
      const product = await upsertFlavor(initial._id, {
        flavorId,
        flavorKey: flavor.flavorKey,
        label: flavor.label,
        gradient,
        tasteTag: patch.tasteTag ?? flavor.tasteTag ?? "",
        coolingTag: patch.coolingTag ?? flavor.coolingTag ?? "",
        isActive: flavor.isActive !== false,
      });
      setFlavors(product.flavors || []);
      onSaved();
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Не удалось сохранить фильтр вкуса',
        description: String(e?.message || e),
      });
    } finally {
      setSavingFlavorId('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? 'Товар' : 'Новый товар'}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 py-2 lg:grid-cols-[minmax(0,280px)_1fr]">
          <div className="space-y-3">
            <ProductPreviewPanel form={form} />
            <div className="rounded-xl border border-border p-2">
              <div className="mb-1 text-[10px] uppercase text-muted-2">Страница товара</div>
              {form.orderImgUrl ? (
                <img src={resolveCrmMediaUrl(form.orderImgUrl)} alt="" className="max-h-36 w-full rounded object-contain" />
              ) : (
                <div className="flex h-20 items-center justify-center text-[12px] text-muted-2">
                  Нет фото страницы
                </div>
              )}
            </div>
            <div className="rounded-xl border border-border p-2">
              <div className="mb-1 text-[10px] uppercase text-muted-2">Чекаут товара</div>
              {form.checkoutImgUrl ? (
                <img src={resolveCrmMediaUrl(form.checkoutImgUrl)} alt="" className="max-h-28 w-full rounded object-contain" />
              ) : (
                <div className="flex h-16 items-center justify-center text-[12px] text-muted-2">
                  Нет фото чекаута
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <Field label="Категория">
              <select
                className="input-base w-full"
                value={form.categoryKey}
                onChange={(e) => set({ categoryKey: e.target.value })}
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c._id} value={c.key}>{c.title}</option>
                ))}
              </select>
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Название 1">
                <Input value={form.title1} onChange={(e) => set({ title1: e.target.value })} />
              </Field>
              <Field label="Название 2">
                <Input value={form.title2} onChange={(e) => set({ title2: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Цена, zł">
                <Input type="number" value={form.price} onChange={(e) => set({ price: Number(e.target.value) })} />
              </Field>
              <Field label="Порядок">
                <Input type="number" value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} />
              </Field>
            </div>

            <Section label="Карточка каталога">
              <ImageUrlField
                label="Фото карточки в каталоге"
                value={form.catalogArtUrl}
                onChange={(v) =>
                  set({
                    catalogArtUrl: v,
                    catalogArtOnly: v ? true : form.catalogArtOnly,
                    cardShowTitle: v ? false : form.cardShowTitle,
                    cardPricePlace: v
                      ? form.cardPricePlace || 'bottom'
                      : form.cardPricePlace,
                  })
                }
                compact
                replaceLabel="Заменить фото"
              />
              <p className="mt-2 text-[11px] text-muted-2">
                Загрузите готовый макет карточки. После сохранения магазин покажет это фото в каталоге.
              </p>
              <div className="mt-3 flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <div>
                  <div className="text-[13px]">Готовое фото без фона и утки</div>
                  <p className="text-[11px] text-muted-2">
                    Карточка = одно загруженное фото, без отдельных слоёв.
                  </p>
                </div>
                <Switch
                  checked={!!form.catalogArtOnly}
                  onCheckedChange={(v) =>
                    set({
                      catalogArtOnly: v,
                      cardShowTitle: v ? false : true,
                      cardPricePlace: v
                        ? form.cardPricePlace || 'bottom'
                        : form.cardPricePlace || 'top',
                    })
                  }
                />
              </div>
              {!form.catalogArtOnly ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <ImageUrlField label="Фон" value={form.cardBgUrl} onChange={(v) => set({ cardBgUrl: v })} compact />
                  <ImageUrlField label="Утка" value={form.cardDuckUrl} onChange={(v) => set({ cardDuckUrl: v })} compact />
                </div>
              ) : null}
              <div className="mt-3 flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <div>
                  <div className="text-[13px]">Писать название на карточке</div>
                  <p className="text-[11px] text-muted-2">
                    Выключите, если название уже есть на фото.
                  </p>
                </div>
                <Switch
                  checked={form.cardShowTitle !== false}
                  onCheckedChange={(v) => set({ cardShowTitle: v })}
                />
              </div>
              <div className="mt-3">
                <div className="mb-2 text-[12px] font-medium text-foreground">Цена на карточке</div>
                <div className="flex flex-wrap gap-2">
                  <Chip
                    active={form.cardPricePlace !== 'bottom'}
                    onClick={() => set({ cardPricePlace: 'top' })}
                  >
                    Сверху
                  </Chip>
                  <Chip
                    active={form.cardPricePlace === 'bottom'}
                    onClick={() => set({ cardPricePlace: 'bottom' })}
                  >
                    Снизу
                  </Chip>
                </div>
              </div>
            </Section>

            {!form.catalogArtOnly ? (
              <Section label="Расположение">
                <div className="flex flex-wrap gap-2">
                  {PRODUCT_LAYOUTS.map((l) => (
                    <Chip
                      key={l.id}
                      active={form.classCardDuck === l.value.classCardDuck}
                      onClick={() => set(l.value)}
                    >
                      {l.id === 1 ? 'Утка справа' : 'Утка слева'}
                    </Chip>
                  ))}
                </div>
              </Section>
            ) : null}

            <p className="text-[11px] text-muted-2">
              {form.catalogArtOnly
                ? 'После сохранения магазин покажет загруженное фото целиком. Название и цену можно включить отдельно.'
                : 'Після збереження фон і утка зливаються в одне WebP для картки каталогу. Сторінка товару лишає окреме фото з її пропорціями.'}
            </p>
            <Section label="Страница товара">
              <ImageUrlField
                label="Фото страницы товара"
                value={form.orderImgUrl}
                onChange={(v) => set({ orderImgUrl: v })}
                compact
                replaceLabel="Заменить фото"
              />
              <p className="mt-2 text-[11px] text-muted-2">
                Это фото открывается на странице товара. Карточка каталога не меняется. Чекаут может иметь своё фото.
              </p>
            </Section>
            <Section label="Чекаут товара">
              <ImageUrlField
                label="Фото чекаута товара"
                value={form.checkoutImgUrl}
                onChange={(v) => set({ checkoutImgUrl: v })}
                compact
                replaceLabel="Заменить фото"
              />
              <p className="mt-2 text-[11px] text-muted-2">
                Это фото показывается на карточке товара в корзине. Если пусто, остаётся обычная карточка.
              </p>
            </Section>

            <Section label="Бейдж">
              <div className="flex flex-wrap gap-2">
                {PRODUCT_BADGE_PRESETS.map((p) => (
                  <Chip
                    key={p.label}
                    active={form.newBadge === p.newBadge}
                    onClick={() => set({ newBadge: p.newBadge, classNewBadge: p.classNewBadge })}
                  >
                    {p.label}
                  </Chip>
                ))}
              </div>
            </Section>

            <RgbTripletField
              label="Accent RGB (акцент страницы)"
              value={form.accentColor}
              onChange={(v) => set({ accentColor: v })}
            />

            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <span className="text-[13px]">В магазине</span>
              <Switch checked={form.isActive} onCheckedChange={(v) => set({ isActive: v })} />
            </div>

            {initial ? (
              <Section label="Вкусы">
                <p className="mb-2 text-[11px] text-muted-2">
                  Для фильтра в магазине у каждого вкуса можно задать
                  «Сладкое/Кислое» и «С холодком/Без холодка».
                </p>
                <div className="space-y-3">
                  {flavors.map((f) => (
                    <div
                      key={f._id}
                      className="rounded-xl border border-border bg-[hsl(232_18%_10%)] p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12px] text-white"
                          style={{
                            background: `linear-gradient(135deg, ${f.gradient?.[0] || '#333'}, ${f.gradient?.[1] || '#666'})`,
                          }}
                        >
                          {f.label}
                        </span>
                        <button
                          type="button"
                          className="text-[12px] text-muted-2 hover:text-foreground"
                          onClick={() => removeFlavorMut.mutate(f._id)}
                        >
                          Удалить
                        </button>
                      </div>
                      <FlavorFilterTags
                        tasteTag={String(f.tasteTag || '')}
                        coolingTag={String(f.coolingTag || '')}
                        disabled={savingFlavorId === String(f._id)}
                        onChange={(patch) => updateFlavorTags(f, patch)}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-3 space-y-3 rounded-xl border border-dashed border-border p-3">
                  <Field label="Новый вкус">
                    <Input
                      placeholder="Например, Mango Ice"
                      value={newFlavor.label}
                      onChange={(e) => setNewFlavor((x) => ({ ...x, label: e.target.value }))}
                    />
                  </Field>
                  <FlavorGradientPickers
                    gradient0={newFlavor.gradient0}
                    gradient1={newFlavor.gradient1}
                    onChange0={(v) => setNewFlavor((x) => ({ ...x, gradient0: v }))}
                    onChange1={(v) => setNewFlavor((x) => ({ ...x, gradient1: v }))}
                  />
                  <Field label="Фильтр">
                    <FlavorFilterTags
                      tasteTag={newFlavor.tasteTag}
                      coolingTag={newFlavor.coolingTag}
                      onChange={(patch) =>
                        setNewFlavor((x) => ({ ...x, ...patch }))
                      }
                    />
                  </Field>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="mt-2"
                  disabled={!newFlavor.label.trim() || flavorMut.isPending}
                  onClick={() => flavorMut.mutate()}
                >
                  + Вкус
                </Button>
              </Section>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending || !form.categoryKey || !form.title1.trim()}>
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Catalog() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('products');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [catDialog, setCatDialog] = useState({ open: false, item: null });
  const [prodDialog, setProdDialog] = useState({ open: false, item: null });
  const [smartPricingOpen, setSmartPricingOpen] = useState(false);
  const [toggleId, setToggleId] = useState('');

  const enabled = Boolean(CRM_API_URL);

  const { data: categories = [], isLoading: catLoading } = useQuery({
    queryKey: ['crm-catalog-categories'],
    enabled,
    queryFn: () => listCategories({ activeOnly: false }),
  });

  const { data: products = [], isLoading: prodLoading } = useQuery({
    queryKey: ['crm-catalog-products', categoryFilter],
    enabled,
    queryFn: () => listProducts({ activeOnly: false, categoryKey: categoryFilter }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['crm-catalog-categories'] });
    qc.invalidateQueries({ queryKey: ['crm-catalog-products'] });
  };

  const catTitleByKey = useMemo(() => {
    const m = new Map();
    for (const c of categories) m.set(c.key, c.title);
    return m;
  }, [categories]);

  const q = search.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    if (!q) return categories;
    return categories.filter(
      (c) =>
        String(c.title || '').toLowerCase().includes(q) ||
        String(c.key || '').toLowerCase().includes(q)
    );
  }, [categories, q]);

  const filteredProducts = useMemo(() => {
    if (!q) return products;
    return products.filter((p) => {
      const title = [p.title1, p.title2, p.productKey].join(' ').toLowerCase();
      return title.includes(q);
    });
  }, [products, q]);

  const delCat = useMutation({
    mutationFn: deleteCategory,
    onSuccess: refresh,
    onError: (e) =>
      toast({
        variant: 'destructive',
        title: 'Не удалось удалить',
        description: e.message === 'CATEGORY_HAS_PRODUCTS'
          ? 'Сначала уберите товары из категории'
          : String(e.message),
      }),
  });

  const delProd = useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => {
      refresh();
      toast({ title: 'Удалено' });
    },
  });

  const toggleCat = useMutation({
    mutationFn: (c) => saveCategory(c._id, { isActive: !c.isActive }),
    onMutate: (c) => setToggleId(c._id),
    onSettled: () => setToggleId(''),
    onSuccess: refresh,
  });

  const toggleProd = useMutation({
    mutationFn: (p) => saveProduct(p._id, { isActive: !p.isActive }),
    onMutate: (p) => setToggleId(p._id),
    onSettled: () => setToggleId(''),
    onSuccess: refresh,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-foreground">Каталог магазина</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Карточки как в mini app: фон, утка, плашки, цены. Клик по карточке — редактирование.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setSmartPricingOpen(true)}
        >
          Настройки смарт-цен
        </Button>
      </div>

      <SmartPricingPanel
        open={smartPricingOpen}
        onOpenChange={setSmartPricingOpen}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Chip active={tab === 'products'} onClick={() => setTab('products')}>Товары</Chip>
          <Chip active={tab === 'categories'} onClick={() => setTab('categories')}>Категории</Chip>
        </div>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск…"
            className="pl-9"
          />
        </div>

        {tab === 'products' ? (
          <select
            className="input-base min-w-[160px]"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">Все категории</option>
            {categories.map((c) => (
              <option key={c._id} value={c.key}>{c.title}</option>
            ))}
          </select>
        ) : null}

        <Button
          size="sm"
          onClick={() =>
            tab === 'categories'
              ? setCatDialog({ open: true, item: null })
              : setProdDialog({ open: true, item: null })
          }
        >
          <Plus className="mr-1 h-4 w-4" />
          {tab === 'categories' ? 'Категория' : 'Товар'}
        </Button>
      </div>

      {tab === 'categories' ? (
        catLoading ? (
          <p className="text-[13px] text-muted-2">Загрузка…</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredCategories.map((c) => (
              <CategoryGridCard
                key={c._id}
                category={c}
                toggling={toggleId === c._id}
                onEdit={(item) => setCatDialog({ open: true, item })}
                onDelete={(item) => {
                  if (window.confirm(`Удалить «${item.title}»?`)) delCat.mutate(item._id);
                }}
                onToggleActive={(item) => toggleCat.mutate(item)}
              />
            ))}
          </div>
        )
      ) : prodLoading ? (
        <p className="text-[13px] text-muted-2">Загрузка…</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((p) => (
            <ProductGridCard
              key={p._id}
              product={p}
              categoryTitle={catTitleByKey.get(p.categoryKey)}
              toggling={toggleId === p._id}
              onEdit={(item) => setProdDialog({ open: true, item })}
              onDelete={(item) => {
                if (window.confirm('Удалить товар?')) delProd.mutate(item._id);
              }}
              onToggleActive={(item) => toggleProd.mutate(item)}
            />
          ))}
        </div>
      )}

      {!catLoading && tab === 'categories' && filteredCategories.length === 0 && (
        <p className="text-center text-[13px] text-muted-2">Ничего не найдено</p>
      )}
      {!prodLoading && tab === 'products' && filteredProducts.length === 0 && (
        <p className="text-center text-[13px] text-muted-2">Ничего не найдено</p>
      )}

      <CategoryEditorDialog
        open={catDialog.open}
        onOpenChange={(o) => setCatDialog((s) => ({ ...s, open: o }))}
        initial={catDialog.item}
        onSaved={refresh}
      />
      <ProductEditorDialog
        open={prodDialog.open}
        onOpenChange={(o) => setProdDialog((s) => ({ ...s, open: o }))}
        initial={prodDialog.item}
        categories={categories}
        onSaved={refresh}
      />
    </div>
  );
}
