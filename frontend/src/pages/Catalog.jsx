import { AnimatePresence, motion } from "framer-motion";
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { getConcerns, getProducts } from "@/api";
import PageContainer from "@/components/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice } from "@/lib/utils";

const CATEGORIES = [
  { value: "all", label: "All categories" },
  { value: "cleanser", label: "Cleanser" },
  { value: "toner", label: "Toner" },
  { value: "essence", label: "Essence" },
  { value: "serum", label: "Serum" },
  { value: "moisturizer", label: "Moisturizer" },
  { value: "spf", label: "SPF" },
  { value: "mask", label: "Mask" },
];

const SKIN_TYPES = [
  { value: "all", label: "Any skin type" },
  { value: "oily", label: "Oily" },
  { value: "dry", label: "Dry" },
  { value: "combination", label: "Combination" },
  { value: "normal", label: "Normal" },
];

const SORTS = [
  { value: "name", label: "Name" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];

const PAGE_SIZE = 30;

function ProductImage({ product }) {
  if (product.image_url) {
    return (
      <img
        src={product.image_url}
        alt={`${product.brand} ${product.name}`}
        loading="lazy"
        className="h-40 w-full rounded-t-2xl bg-muted object-contain p-4"
      />
    );
  }
  return (
    <div className="flex h-40 w-full items-center justify-center rounded-t-2xl bg-muted font-serif-display text-4xl text-primary/40">
      {product.brand.slice(0, 1)}
    </div>
  );
}

export default function Catalog() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [skinType, setSkinType] = useState("all");
  const [concern, setConcern] = useState("all");
  const [concerns, setConcerns] = useState([]);
  const [curatedOnly, setCuratedOnly] = useState(false);
  const [sort, setSort] = useState("name");
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(null);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fallbackInfo, setFallbackInfo] = useState(null);

  // Guards against a slow "load more" response landing after the filters have
  // since changed, which would otherwise append stale-filter results onto a
  // freshly replaced list (see d722702 for the same stale-async-write pattern).
  const filterEpochRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    getConcerns()
      .then((data) => {
        if (!mountedRef.current) return;
        setConcerns(data);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setError(err.message);
      });
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => {
      const epoch = ++filterEpochRef.current;
      getProducts({
        q,
        category: category === "all" ? undefined : category,
        skin_type: skinType === "all" ? undefined : skinType,
        concern: concern === "all" ? undefined : concern,
        sort,
        source: curatedOnly ? "curated" : undefined,
        limit: PAGE_SIZE,
        offset: 0,
        fallback: true,
      })
        .then((data) => {
          if (filterEpochRef.current !== epoch || !mountedRef.current) return;
          setProducts(data.products);
          setOffset(0);
          setHasMore(!data.fallback_applied && data.products.length === PAGE_SIZE);
          setFallbackInfo(data.fallback_applied ? data.relaxed_filters : null);
        })
        .catch((err) => {
          if (filterEpochRef.current !== epoch || !mountedRef.current) return;
          setError(err.message);
        });
    }, 200);
    return () => clearTimeout(handle);
  }, [q, category, skinType, concern, sort, curatedOnly]);

  function loadMore() {
    const epoch = filterEpochRef.current;
    const nextOffset = offset + PAGE_SIZE;
    setLoadingMore(true);
    getProducts({
      q,
      category: category === "all" ? undefined : category,
      skin_type: skinType === "all" ? undefined : skinType,
      concern: concern === "all" ? undefined : concern,
      sort,
      source: curatedOnly ? "curated" : undefined,
      limit: PAGE_SIZE,
      offset: nextOffset,
    })
      .then((data) => {
        if (filterEpochRef.current !== epoch || !mountedRef.current) return;
        setProducts((prev) => [...(prev ?? []), ...data]);
        setOffset(nextOffset);
        setHasMore(data.length === PAGE_SIZE);
      })
      .catch((err) => {
        if (filterEpochRef.current !== epoch || !mountedRef.current) return;
        setError(err.message);
      })
      .finally(() => {
        if (!mountedRef.current) return;
        setLoadingMore(false);
      });
  }

  const CONCERNS = [{ value: "all", label: "All concerns" }, ...concerns.map((c) => ({ value: c.id, label: c.label }))];

  return (
    <PageContainer className="max-w-5xl py-10 sm:py-14">
      <h1 className="font-serif-display text-3xl sm:text-4xl">Browse the shelf</h1>
      <p className="mt-2 text-muted-foreground">Every product in the catalog. Search or filter to find what you need.</p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-10"
            type="search"
            placeholder="Search brand or product…"
            aria-label="Search brand or product"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-[168px]" aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={skinType} onValueChange={setSkinType}>
          <SelectTrigger className="w-[168px]" aria-label="Filter by skin type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SKIN_TYPES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={concern} onValueChange={setConcern}>
          <SelectTrigger className="w-[168px]" aria-label="Filter by concern">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CONCERNS.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="w-[188px]" aria-label="Sort products by">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORTS.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={curatedOnly} onCheckedChange={(v) => setCuratedOnly(v === true)} />
          Quiz-matched picks only
        </label>
      </div>

      {error && <p role="alert" className="mt-8 text-sm text-destructive">Couldn't load products ({error}).</p>}

      {products && products.length === 0 && (
        <p className="mt-16 text-center text-muted-foreground">No products match those filters.</p>
      )}

      {products && products.length > 0 && fallbackInfo && (
        <p className="mt-8 text-sm text-muted-foreground">
          No exact matches for your filters — showing the closest products instead.
        </p>
      )}

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {products ? (
          <AnimatePresence mode="popLayout">
            {products.map((p, i) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.3, delay: Math.min(i, 6) * 0.04 }}
              >
                <Card className="h-full overflow-hidden">
                  <ProductImage product={p} />
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs uppercase tracking-wide text-muted-foreground">
                          {p.brand}
                        </div>
                        <div className="truncate font-serif-display text-lg leading-snug">{p.name}</div>
                      </div>
                      {p.price != null && (
                        <div className="whitespace-nowrap font-semibold text-primary">{formatPrice(p.price)}</div>
                      )}
                    </div>
                    <div className="mt-2 text-sm text-primary/80">{p.ingredient}</div>
                    {p.blurb && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.blurb}</p>}
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <Badge>{p.category}</Badge>
                      {p.skin_types.map((s) => (
                        <Badge key={s} variant="outline">
                          {s}
                        </Badge>
                      ))}
                      {p.source === "external" && <Badge variant="muted">not in quiz matching</Badge>}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        ) : (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-80 w-full" />)
        )}
      </div>

      {products && hasMore && (
        <div className="mt-10 flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </PageContainer>
  );
}
