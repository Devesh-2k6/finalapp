from datetime import datetime, UTC
from typing import Annotated
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

import schemas
from auth_service import get_current_shop_owner, get_current_active_shop_owner
from db.models import User, Product, Shop, Reservation, ReservationStatus, Order, Review
from db.session import get_db
from routers.shops import _get_owner_shop
from services.ml import generate_forecast_and_price_recommendation, train_diagnostics_model

router = APIRouter(prefix="/shops/me", tags=["Analytics"])


@router.get("/analytics", response_model=schemas.AnalyticsResponse)
def get_shop_analytics(
    user: Annotated[User, Depends(get_current_active_shop_owner)],
    db: Annotated[Session, Depends(get_db)],
):
    shop = _get_owner_shop(user, db)
    
    # Total products (all products created by this shop)
    total_products = db.query(Product).filter(Product.shop_id == shop.id).count()
    
    # Active deals (products with quantity > 0 and expiry_date in the future and is_active == True)
    now = datetime.now(UTC).replace(tzinfo=None)
    active_deals = db.query(Product).filter(
        Product.shop_id == shop.id,
        Product.quantity > 0,
        Product.expiry_date > now,
        Product.is_active == True
    ).count()
    
    # Orders received (count of customer orders received by the shop)
    orders_received = db.query(Order).filter(Order.shop_id == shop.id).count()
    
    # Total revenue (only completed/delivered orders/reservations)
    completed_orders_revenue = db.query(func.sum(Order.total_price)).filter(
        Order.shop_id == shop.id,
        Order.status.in_(["DELIVERED", "COMPLETED"])
    ).scalar() or 0.0
    
    completed_reservations_revenue = db.query(func.sum(Reservation.total_price)).filter(
        Reservation.shop_id == shop.id,
        Reservation.status == ReservationStatus.COMPLETED
    ).scalar() or 0.0
    
    total_revenue = completed_orders_revenue + completed_reservations_revenue
    
    # Total items saved (completed/delivered orders/reservations quantity)
    completed_orders_items = db.query(func.sum(Order.quantity)).filter(
        Order.shop_id == shop.id,
        Order.status.in_(["DELIVERED", "COMPLETED"])
    ).scalar() or 0
    
    completed_reservations_items = db.query(func.sum(Reservation.quantity)).filter(
        Reservation.shop_id == shop.id,
        Reservation.status == ReservationStatus.COMPLETED
    ).scalar() or 0
    
    total_items_saved = completed_orders_items + completed_reservations_items
    
    # Active non-completed, non-cancelled orders + reservations
    active_orders = db.query(Order).filter(
        Order.shop_id == shop.id,
        ~Order.status.in_(["DELIVERED", "COMPLETED", "CANCELLED", "REJECTED"])
    ).count()
    
    active_res = db.query(Reservation).filter(
        Reservation.shop_id == shop.id,
        Reservation.status == ReservationStatus.PENDING
    ).count()
    
    active_reservations = active_orders + active_res
    
    # Recent Reviews
    recent_reviews = db.query(Review).filter(Review.shop_id == shop.id).order_by(Review.created_at.desc()).limit(5).all()
    
    return schemas.AnalyticsResponse(
        total_revenue=total_revenue,
        total_items_saved=total_items_saved,
        active_reservations=active_reservations,
        average_rating=shop.average_rating,
        recent_reviews=recent_reviews,
        total_products=total_products,
        active_deals=active_deals,
        orders_received=orders_received,
        revenue_summary=total_revenue
    )


@router.get("/analytics/ai-inventory")
def get_shop_ai_inventory(
    user: Annotated[User, Depends(get_current_active_shop_owner)],
    db: Annotated[Session, Depends(get_db)],
):
    shop = _get_owner_shop(user, db)
    
    # Active products
    now = datetime.now(UTC).replace(tzinfo=None)
    active_products = db.query(Product).filter(
        Product.shop_id == shop.id,
        Product.quantity > 0,
        Product.expiry_date > now,
        Product.is_active == True
    ).all()
    
    total_probability = 0.0
    risk_counts = {"Low": 0, "Medium": 0, "High": 0}
    predicted_sellout_24h = 0
    
    for prod in active_products:
        forecast = generate_forecast_and_price_recommendation(db, prod)
        total_probability += forecast["rescue_probability"]
        risk_counts[forecast["spoilage_risk_score"]] += 1
        if forecast["sellout_hours"] <= 24.0:
            predicted_sellout_24h += 1
            
    average_prob = round(total_probability / len(active_products), 1) if active_products else 0.0
    
    # Recovered revenue and rescued items
    completed_orders_revenue = db.query(func.sum(Order.total_price)).filter(
        Order.shop_id == shop.id,
        Order.status.in_(["DELIVERED", "COMPLETED"])
    ).scalar() or 0.0
    
    completed_reservations_revenue = db.query(func.sum(Reservation.total_price)).filter(
        Reservation.shop_id == shop.id,
        Reservation.status == ReservationStatus.COMPLETED
    ).scalar() or 0.0
    
    total_revenue = completed_orders_revenue + completed_reservations_revenue
    
    completed_orders_items = db.query(func.sum(Order.quantity)).filter(
        Order.shop_id == shop.id,
        Order.status.in_(["DELIVERED", "COMPLETED"])
    ).scalar() or 0
    
    completed_reservations_items = db.query(func.sum(Reservation.quantity)).filter(
        Reservation.shop_id == shop.id,
        Reservation.status == ReservationStatus.COMPLETED
    ).scalar() or 0
    
    total_items_saved = completed_orders_items + completed_reservations_items
    
    # Footprint calculations
    co2_saved = round(total_items_saved * 2.5, 1)
    water_saved = round(total_items_saved * 150.0, 1)
    
    return {
        "average_rescue_probability": average_prob,
        "risk_counts": risk_counts,
        "total_recovered_revenue": total_revenue,
        "co2_saved_kg": co2_saved,
        "water_saved_liters": water_saved,
        "items_rescued": total_items_saved,
        "predicted_sellout_within_24h": predicted_sellout_24h
    }


@router.get("/ml-diagnostics")
def get_shop_ml_diagnostics(
    user: Annotated[User, Depends(get_current_active_shop_owner)],
    db: Annotated[Session, Depends(get_db)],
):
    shop = _get_owner_shop(user, db)
    now = datetime.now(UTC).replace(tzinfo=None)

    shop_products = db.query(Product).filter(Product.shop_id == shop.id).all()
    shop_orders = db.query(Order).filter(Order.shop_id == shop.id).all()
    shop_reservations = db.query(Reservation).filter(Reservation.shop_id == shop.id).all()

    risk_counts = {"Low": 0, "Medium": 0, "High": 0}
    category_map = {}
    product_diagnostics = []

    expired_products = 0
    inactive_products = 0
    out_of_stock_products = 0
    total_units_in_stock = 0
    total_mrp_value = 0.0
    total_clearance_value = 0.0
    total_discount_fraction = 0.0
    total_shelf_life_hours = 0.0
    total_rescue_prob = 0.0
    predicted_sellout_24h = 0
    active_count = 0

    for p in shop_products:
        orig = max(0.0, float(p.original_price or 0.0))
        curr = float(p.discount_price if p.discount_price is not None else orig)
        qty = max(0, int(p.quantity or 0))
        is_active = bool(p.is_active)
        exp_dt = p.expiry_date.replace(tzinfo=None) if getattr(p, "expiry_date", None) else None
        is_expired = bool(exp_dt and exp_dt <= now)
        hours_left = round((exp_dt - now).total_seconds() / 3600.0, 1) if exp_dt else None
        days_left = max(0.1, hours_left / 24.0) if hours_left is not None else 3.0

        if not is_active:
            inactive_products += 1
        if is_expired:
            expired_products += 1
        if qty <= 0:
            out_of_stock_products += 1

        is_sellable = is_active and not is_expired and qty > 0
        discount_pct = max(0, round(((orig - curr) / orig) * 100)) if orig > 0 else 0

        cat = str(getattr(p, "category", "OTHER") or "OTHER").upper()
        if hasattr(getattr(p, "category", None), "value"):
            cat = str(p.category.value).upper()
        cat_entry = category_map.setdefault(cat, {
            "category": cat,
            "count": 0,
            "units": 0,
            "mrp_value": 0.0,
            "clearance_value": 0.0,
        })
        cat_entry["count"] += 1

        forecast = generate_forecast_and_price_recommendation(db, p)
        spoilage_risk = "Low"
        recommendation = "Fresh inventory window — current markdown is balanced."
        if not is_active:
            spoilage_risk = "Inactive"
            recommendation = "Listing is paused/inactive. Re-enable if stock is still fresh."
        elif is_expired:
            spoilage_risk = "Expired"
            recommendation = "Past expiry date — remove or archive this listing immediately."
        elif qty <= 0:
            spoilage_risk = "Inactive"
            recommendation = "Out of stock — restock or archive listing."
        else:
            active_count += 1
            total_units_in_stock += qty
            total_mrp_value += orig * qty
            total_clearance_value += curr * qty
            total_discount_fraction += ((orig - curr) / orig) if orig > 0 else 0.0
            total_shelf_life_hours += max(0.0, hours_left or 0.0)
            total_rescue_prob += forecast["rescue_probability"]
            if forecast["sellout_hours"] <= 24.0:
                predicted_sellout_24h += 1
            spoilage_risk = forecast["spoilage_risk_score"]
            risk_counts[spoilage_risk] = risk_counts.get(spoilage_risk, 0) + 1
            cat_entry["units"] += qty
            cat_entry["mrp_value"] = round(cat_entry["mrp_value"] + orig * qty, 2)
            cat_entry["clearance_value"] = round(cat_entry["clearance_value"] + curr * qty, 2)
            if spoilage_risk == "High":
                recommendation = (
                    f"Urgent shelf life ({hours_left or 0}h left). Consider "
                    f"{forecast['optimal_discount_percent']}% off (₹{forecast['optimal_price']:.0f})."
                )
            elif spoilage_risk == "Medium":
                recommendation = forecast.get("pricing_explanation") or "Moderate risk — monitor pricing."

        product_diagnostics.append({
            "id": str(p.id),
            "name": p.name or "Untitled Product",
            "category": cat,
            "original_price": round(orig, 2),
            "current_price": round(curr, 2),
            "discount_percent": discount_pct,
            "quantity": qty,
            "expiry_date": exp_dt.isoformat() if exp_dt else None,
            "hours_left": hours_left,
            "is_active": is_active,
            "is_expired": is_expired,
            "stock_value_mrp": round(orig * qty, 2),
            "stock_value_clearance": round(curr * qty, 2),
            "rescue_probability": forecast["rescue_probability"] if is_sellable else 0,
            "spoilage_risk": spoilage_risk,
            "sellout_hours": forecast["sellout_hours"] if is_sellable else 0,
            "optimal_discount_percent": forecast["optimal_discount_percent"],
            "optimal_price": forecast["optimal_price"],
            "recommendation": recommendation,
        })

    rank_map = {"High": 0, "Medium": 1, "Low": 2, "Expired": 3, "Inactive": 4}
    product_diagnostics.sort(
        key=lambda x: (rank_map.get(x["spoilage_risk"], 5), x["hours_left"] if x["hours_left"] is not None else 9999)
    )

    completed_order_statuses = {"DELIVERED", "COMPLETED"}
    cancelled_order_statuses = {"CANCELLED", "REJECTED"}
    orders_completed = sum(1 for o in shop_orders if str(o.status or "").upper() in completed_order_statuses)
    orders_cancelled = sum(1 for o in shop_orders if str(o.status or "").upper() in cancelled_order_statuses)
    orders_pending = max(0, len(shop_orders) - orders_completed - orders_cancelled)

    res_completed = sum(1 for r in shop_reservations if r.status == ReservationStatus.COMPLETED)
    res_cancelled = sum(1 for r in shop_reservations if r.status in (ReservationStatus.CANCELLED, ReservationStatus.EXPIRED))
    res_pending = max(0, len(shop_reservations) - res_completed - res_cancelled)

    recovered_revenue = round(
        sum(float(o.total_price or 0.0) for o in shop_orders if str(o.status or "").upper() in completed_order_statuses)
        + sum(float(r.total_price or 0.0) for r in shop_reservations if r.status == ReservationStatus.COMPLETED),
        2,
    )
    pending_revenue = round(
        sum(
            float(o.total_price or 0.0)
            for o in shop_orders
            if str(o.status or "").upper() not in completed_order_statuses | cancelled_order_statuses
        )
        + sum(
            float(r.total_price or 0.0)
            for r in shop_reservations
            if r.status not in (ReservationStatus.COMPLETED, ReservationStatus.CANCELLED, ReservationStatus.EXPIRED)
        ),
        2,
    )
    items_rescued = (
        sum(int(o.quantity or 0) for o in shop_orders if str(o.status or "").upper() in completed_order_statuses)
        + sum(int(r.quantity or 0) for r in shop_reservations if r.status == ReservationStatus.COMPLETED)
    )

    recent_activity = []
    for o in shop_orders:
        recent_activity.append({
            "id": str(o.id),
            "product_name": o.product.name if getattr(o, "product", None) else "Order Item",
            "quantity": int(o.quantity or 1),
            "total_price": round(float(o.total_price or 0.0), 2),
            "status": str(o.status or "PENDING").upper(),
            "order_type": str(getattr(o, "order_type", "DELIVERY") or "DELIVERY").upper(),
            "created_at": o.created_at.isoformat() if getattr(o, "created_at", None) else None,
        })
    for r in shop_reservations:
        recent_activity.append({
            "id": str(r.id),
            "product_name": r.product.name if getattr(r, "product", None) else "Pickup Reservation",
            "quantity": int(r.quantity or 1),
            "total_price": round(float(r.total_price or 0.0), 2),
            "status": r.status.value if hasattr(r.status, "value") else str(r.status),
            "order_type": "PICKUP",
            "created_at": r.created_at.isoformat() if getattr(r, "created_at", None) else None,
        })
    recent_activity.sort(key=lambda x: x["created_at"] or "", reverse=True)
    recent_activity = recent_activity[:6]

    approval_status = str(getattr(shop, "approval_status", "PENDING") or "PENDING").upper()
    alerts = []
    if approval_status != "APPROVED":
        alerts.append({
            "severity": "medium" if approval_status == "PENDING" else "high",
            "title": f"Store status: {approval_status}",
            "message": "Listings are only visible on the public marketplace when approved by an admin.",
        })
    if not getattr(shop, "location_verified", False):
        alerts.append({
            "severity": "medium",
            "title": "Store location not verified",
            "message": "Verify your store address and map pin in Settings to build customer trust.",
        })
    if not (getattr(shop, "upi_id", None) or "").strip():
        alerts.append({
            "severity": "medium",
            "title": "Delivery orders paused (UPI ID missing)",
            "message": "Add a valid UPI ID in Settings to enable delivery checkout for customers.",
        })
    if expired_products > 0:
        alerts.append({
            "severity": "high",
            "title": f"{expired_products} expired listing{'s' if expired_products != 1 else ''} still in inventory",
            "message": "Archive or remove expired products from your Products tab to keep catalog clean.",
        })
    if len(shop_products) == 0:
        alerts.append({
            "severity": "info",
            "title": "No products listed yet",
            "message": "Add your first surplus deal to activate AI pricing, risk scoring, and sellout forecasts.",
        })

    diag = train_diagnostics_model(db)
    sample_count = len(shop_products) + len(shop_orders) + len(shop_reservations)

    return {
        "generated_at": now.isoformat(),
        "model_status": "calibrated" if sample_count > 0 else "awaiting_data",
        "shop_details": {
            "id": str(shop.id),
            "name": shop.name,
            "category": getattr(shop, "category", None) or "general",
            "address": shop.address,
            "approval_status": approval_status,
            "is_active": bool(shop.is_active),
            "location_verified": bool(getattr(shop, "location_verified", False)),
            "upi_configured": bool((getattr(shop, "upi_id", None) or "").strip()),
            "delivery_enabled": bool(getattr(shop, "delivery_enabled", False) and (getattr(shop, "upi_id", None) or "").strip()),
        },
        "inventory_summary": {
            "total_products": len(shop_products),
            "active_products": active_count,
            "expired_products": expired_products,
            "inactive_products": inactive_products,
            "out_of_stock_products": out_of_stock_products,
            "total_units_in_stock": total_units_in_stock,
            "total_mrp_value": round(total_mrp_value, 2),
            "total_clearance_value": round(total_clearance_value, 2),
            "potential_revenue_recovery": round(total_clearance_value, 2),
            "avg_discount_percent": round((total_discount_fraction / active_count) * 100) if active_count else 0,
            "avg_shelf_life_hours": round(total_shelf_life_hours / active_count, 1) if active_count else 0,
            "avg_rescue_probability": round(total_rescue_prob / active_count, 1) if active_count else 0,
            "predicted_sellout_within_24h": predicted_sellout_24h,
            "risk_counts": risk_counts,
            "categories": sorted(category_map.values(), key=lambda c: c["clearance_value"], reverse=True),
        },
        "sales_summary": {
            "orders_received": len(shop_orders),
            "orders_completed": orders_completed,
            "orders_pending": orders_pending,
            "orders_cancelled": orders_cancelled,
            "reservations_total": len(shop_reservations),
            "reservations_completed": res_completed,
            "reservations_pending": res_pending,
            "items_rescued": items_rescued,
            "recovered_revenue": recovered_revenue,
            "pending_revenue": pending_revenue,
            "customer_savings": 0,
            "co2_saved_kg": round(items_rescued * 2.5, 1),
            "water_saved_liters": round(items_rescued * 150.0, 1),
            "recent_orders": recent_activity,
        },
        "product_diagnostics": product_diagnostics,
        "alerts": alerts,
        "weights": diag["weights"],
        "bias": diag["bias"],
        "epochs": diag.get("epochs", 200),
        "learning_rate": diag.get("learning_rate", 0.05),
        "sample_count": sample_count,
        "loss_history": diag["loss_history"],
        "algorithm": "Multivariate Logistic Regression (Gradient Descent Loss)",
        "accuracy": diag["accuracy"] if sample_count > 0 else 0,
    }
