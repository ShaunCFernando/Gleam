from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db

router = APIRouter(prefix="/api/products", tags=["products"])

# Priority order filters are dropped in during fallback, cumulatively, until the
# query is non-empty.
FALLBACK_RELAX_ORDER = ("concern", "skin_type", "max_price", "category", "q")


def _apply_filters(query, skip, *, q, category, skin_type, concern, max_price):
    """Apply the q/category/skin_type/concern/max_price filters to `query`, skipping
    any filter named in `skip`. `source` is applied by the caller and never passed
    here — it's the user's explicit curated/external choice, not a refinable filter.
    """
    if q and "q" not in skip:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{escaped}%"
        query = query.filter(
            or_(
                models.Product.name.ilike(like, escape="\\"),
                models.Product.brand.ilike(like, escape="\\"),
            )
        )
    if category and "category" not in skip:
        query = query.filter(models.Product.category == category)
    if skin_type and "skin_type" not in skip:
        query = query.filter(
            or_(
                models.Product.skin_types.any(skin_type),
                models.Product.skin_types.any("all"),
            )
        )
    if concern and "concern" not in skip:
        query = query.filter(models.Product.concerns.any(concern))
    if max_price is not None and "max_price" not in skip:
        query = query.filter(models.Product.price <= max_price)
    return query


@router.get("")
def list_products(
    q: Optional[str] = None,
    category: Optional[str] = None,
    skin_type: Optional[str] = None,
    concern: Optional[str] = None,
    max_price: Optional[float] = None,
    source: Optional[str] = None,
    sort: str = "name",
    limit: Optional[int] = Query(default=None, gt=0, le=100),
    offset: int = Query(default=0, ge=0),
    fallback: bool = False,
    db: Session = Depends(get_db),
):
    def run(skip, off):
        query = db.query(models.Product)
        if source:
            query = query.filter(models.Product.source == source)
        query = _apply_filters(
            query, skip, q=q, category=category, skin_type=skin_type, concern=concern, max_price=max_price
        )

        if sort == "price_asc":
            query = query.order_by(models.Product.price.asc().nulls_last())
        elif sort == "price_desc":
            query = query.order_by(models.Product.price.desc().nulls_last())
        else:
            query = query.order_by(models.Product.brand.asc(), models.Product.name.asc())

        if off:
            query = query.offset(off)
        if limit is not None:
            query = query.limit(limit)
        return query.all()

    products = run(set(), offset)

    if not fallback:
        return [schemas.ProductOut.model_validate(p) for p in products]

    relaxed_filters = []
    fallback_applied = False
    if not products and offset == 0:
        skip = set()
        for name in FALLBACK_RELAX_ORDER:
            skip.add(name)
            relaxed_filters.append(name)
            products = run(skip, 0)
            if products:
                fallback_applied = True
                break
        else:
            relaxed_filters = []

    return schemas.ProductListOut(
        products=[schemas.ProductOut.model_validate(p) for p in products],
        fallback_applied=fallback_applied,
        relaxed_filters=relaxed_filters if fallback_applied else [],
    )


@router.get("/{product_id}", response_model=schemas.ProductOut)
def get_product(product_id: str, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product
