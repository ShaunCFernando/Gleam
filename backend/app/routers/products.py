from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, or_
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db

router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("", response_model=list[schemas.ProductOut])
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
    db: Session = Depends(get_db),
):
    query = db.query(models.Product)

    if source:
        query = query.filter(models.Product.source == source)
    if q:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{escaped}%"
        query = query.filter(
            or_(
                models.Product.name.ilike(like, escape="\\"),
                models.Product.brand.ilike(like, escape="\\"),
            )
        )
    if category:
        query = query.filter(models.Product.category == category)
    if skin_type:
        query = query.filter(
            or_(
                models.Product.skin_types.any(skin_type),
                models.Product.skin_types.any("all"),
            )
        )
    if concern:
        # Soft re-rank, not a hard filter: external products always have empty
        # `concerns` (by design, never quiz-matched), so filtering them out
        # here could zero out an entire result page, violating the
        # "never returns an empty list" requirement. Sort concern-matches
        # first instead, keeping everything else that still passed the other
        # filters above, ranked after.
        query = query.order_by(
            case((models.Product.concerns.any(concern), 0), else_=1)
        )
    if max_price is not None:
        query = query.filter(models.Product.price <= max_price)

    if sort == "price_asc":
        query = query.order_by(models.Product.price.asc().nulls_last())
    elif sort == "price_desc":
        query = query.order_by(models.Product.price.desc().nulls_last())
    else:
        query = query.order_by(models.Product.brand.asc(), models.Product.name.asc())

    if offset:
        query = query.offset(offset)
    if limit is not None:
        query = query.limit(limit)

    return query.all()


@router.get("/{product_id}", response_model=schemas.ProductOut)
def get_product(product_id: str, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product
