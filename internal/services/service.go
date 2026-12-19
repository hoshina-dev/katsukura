package services

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"github.com/hoshina-dev/katsukura/internal/apperrors"
	"github.com/hoshina-dev/katsukura/internal/models"
	"github.com/hoshina-dev/katsukura/schema"
	"math"
	"math/big"
	"strconv"
	"strings"
	"time"
)

type Service struct{ repo Store }

func New(r Store) *Service { return &Service{r} }
func (s *Service) write(ctx context.Context, fn func(Store) error) error {
	return apperrors.Translate(s.repo.WithLock(ctx, fn))
}

// read runs fn in a read-only transaction and translates its error.
func read[T any](ctx context.Context, s *Service, fn func(Store) (T, error)) (v T, e error) {
	e = s.repo.Read(ctx, func(r Store) error { v, e = fn(r); return e })
	return v, apperrors.Translate(e)
}
func (s *Service) Parts(ctx context.Context, f models.Filter) (models.Page[models.Part], error) {
	return read(ctx, s, func(r Store) (models.Page[models.Part], error) {
		page, e := r.Parts(ctx, f)
		if e != nil {
			return page, e
		}
		return page, withStock(ctx, r, page.Data)
	})
}

func (s *Service) BOMGraph(ctx context.Context, includeArchived bool) (models.BOMGraph, error) {
	return read(ctx, s, func(r Store) (models.BOMGraph, error) {
		return r.BOMGraph(ctx, includeArchived)
	})
}

func (s *Service) CatalogFacets(ctx context.Context, hasBOM bool, unitType string) (models.CatalogFacets, error) {
	return read(ctx, s, func(r Store) (models.CatalogFacets, error) {
		return r.CatalogFacets(ctx, hasBOM, unitType)
	})
}

// withStock fills each part's item and BOM row counts and resolves prices.
func withStock(ctx context.Context, r Store, parts []models.Part) error {
	ids := make([]uuid.UUID, len(parts))
	for i, p := range parts {
		ids[i] = p.ID
	}
	stock, e := r.Stock(ctx, ids)
	if e != nil {
		return e
	}
	counts, e := r.ComponentCounts(ctx, ids)
	if e != nil {
		return e
	}
	for i, p := range parts {
		v, n := stock[p.ID], counts[p.ID]
		parts[i].Stock, parts[i].ComponentCount = &v, &n
	}
	return r.ResolvePrices(ctx, parts)
}

// resolvePartPtrs resolves composite/effective prices on nested Part pointers.
func resolvePartPtrs(ctx context.Context, r Store, parts []*models.Part) error {
	if len(parts) == 0 {
		return nil
	}
	seen := make(map[uuid.UUID]int, len(parts))
	list := make([]models.Part, 0, len(parts))
	for _, p := range parts {
		if p == nil {
			continue
		}
		if _, ok := seen[p.ID]; ok {
			continue
		}
		seen[p.ID] = len(list)
		list = append(list, *p)
	}
	if e := r.ResolvePrices(ctx, list); e != nil {
		return e
	}
	for _, p := range parts {
		if p == nil {
			continue
		}
		*p = list[seen[p.ID]]
	}
	return nil
}

func (s *Service) Items(ctx context.Context, f models.Filter) (models.Page[models.InventoryItem], error) {
	return read(ctx, s, func(r Store) (models.Page[models.InventoryItem], error) {
		page, e := r.Items(ctx, f)
		if e != nil {
			return page, e
		}
		parts := make([]*models.Part, 0, len(page.Data))
		for i := range page.Data {
			if page.Data[i].Part != nil {
				parts = append(parts, page.Data[i].Part)
			}
		}
		return page, resolvePartPtrs(ctx, r, parts)
	})
}
func (s *Service) Summary(ctx context.Context) (models.Summary, error) {
	return read(ctx, s, func(r Store) (models.Summary, error) { return r.Summary(ctx) })
}
func (s *Service) Part(ctx context.Context, id uuid.UUID) (*models.PartDetail, error) {
	return read(ctx, s, func(r Store) (*models.PartDetail, error) {
		p, e := r.GetPart(ctx, id)
		if e != nil {
			return nil, e
		}
		part := []models.Part{*p}
		if e := withStock(ctx, r, part); e != nil {
			return nil, e
		}
		c, e := r.Components(ctx, id)
		if e != nil {
			return nil, e
		}
		// Child stock lets the UI show what building an item takes
		children := make([]models.Part, 0, len(c))
		for _, v := range c {
			if v.ChildPart != nil {
				children = append(children, *v.ChildPart)
			}
		}
		if e := withStock(ctx, r, children); e != nil {
			return nil, e
		}
		for i, j := 0, 0; i < len(c); i++ {
			if c[i].ChildPart != nil {
				c[i].ChildPart = &children[j]
				j++
			}
		}
		parents, e := r.ParentComponents(ctx, id)
		if e != nil {
			return nil, e
		}
		if parents == nil {
			parents = []models.PartComponent{}
		}
		parentParts := make([]*models.Part, 0, len(parents))
		for i := range parents {
			if parents[i].ParentPart != nil {
				parentParts = append(parentParts, parents[i].ParentPart)
			}
		}
		if e := resolvePartPtrs(ctx, r, parentParts); e != nil {
			return nil, e
		}
		return &models.PartDetail{Part: part[0], Components: c, Parents: parents}, nil
	})
}
func (s *Service) Components(ctx context.Context, id uuid.UUID) ([]models.PartComponent, error) {
	return read(ctx, s, func(r Store) ([]models.PartComponent, error) {
		if _, e := r.GetPart(ctx, id); e != nil {
			return nil, e
		}
		c, e := r.Components(ctx, id)
		if e != nil {
			return nil, e
		}
		children := make([]*models.Part, 0, len(c))
		for i := range c {
			if c[i].ChildPart != nil {
				children = append(children, c[i].ChildPart)
			}
		}
		return c, resolvePartPtrs(ctx, r, children)
	})
}
func (s *Service) Item(ctx context.Context, id uuid.UUID) (*models.ItemDetail, error) {
	return read(ctx, s, func(r Store) (*models.ItemDetail, error) {
		i, e := r.GetItem(ctx, id)
		if e != nil {
			return nil, e
		}
		c, e := r.Installations(ctx, id, true)
		if e != nil {
			return nil, e
		}
		h, e := r.Installations(ctx, id, false)
		if e != nil {
			return nil, e
		}
		parts := []*models.Part{}
		if i.Part != nil {
			parts = append(parts, i.Part)
		}
		for j := range c {
			if c[j].ComponentItem != nil && c[j].ComponentItem.Part != nil {
				parts = append(parts, c[j].ComponentItem.Part)
			}
		}
		for j := range h {
			if h[j].ComponentItem != nil && h[j].ComponentItem.Part != nil {
				parts = append(parts, h[j].ComponentItem.Part)
			}
		}
		if e := resolvePartPtrs(ctx, r, parts); e != nil {
			return nil, e
		}
		return &models.ItemDetail{InventoryItem: *i, Components: c, History: h}, nil
	})
}
func (s *Service) Tree(ctx context.Context, id uuid.UUID, depth int) (*models.TreeNode, error) {
	if depth < 0 || depth > 100 {
		return nil, apperrors.Invalid("depth must be between 0 and 100")
	}
	return read(ctx, s, func(r Store) (*models.TreeNode, error) { return r.Tree(ctx, id, depth) })
}

// MaxNewItems caps how many items one CreateItems call may add.
const MaxNewItems = 1000

// maxQuantity is the largest BOM quantity the database column holds.
const maxQuantity = math.MaxInt32

// maxThreshold is the largest low stock threshold the database column holds.
const maxThreshold = math.MaxInt32

// wholeNumber parses a JSON value as a whole number, rejecting fractions and
// anything that is not a number.
func wholeNumber(v any) (int64, bool) {
	switch x := v.(type) {
	case json.Number:
		n, err := strconv.ParseInt(string(x), 10, 64)
		return n, err == nil
	case float64:
		if x != float64(int64(x)) {
			return 0, false
		}
		return int64(x), true
	}
	return 0, false
}

// newSKU returns "RF-" plus 8 random hex digits, used when a part has no SKU.
func newSKU() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "RF-" + strings.ToUpper(hex.EncodeToString(b))
}

// newSerialNumber returns "RF-SN-" plus 12 random digits.
func newSerialNumber() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(9e11))
	return fmt.Sprintf("RF-SN-%d", n.Int64()+1e11)
}

func (s *Service) CreatePart(ctx context.Context, p *models.Part) error {
	if strings.TrimSpace(p.Name) == "" {
		return apperrors.Invalid("name is required")
	}
	p.SKU = strings.TrimSpace(p.SKU)
	if p.SKU == "" {
		p.SKU = newSKU()
	}
	p.Name = strings.TrimSpace(p.Name)
	p.Description = trimNullable(p.Description)
	urls, err := normalizeSpecificationPDFs(p.SpecificationPDFURLs)
	if err != nil {
		return err
	}
	p.SpecificationPDFURLs = urls
	p.ID = uuid.New()
	p.ArchivedAt = nil
	if p.SerialAware == nil {
		aware := true
		p.SerialAware = &aware
	}
	if p.LowStockThreshold == nil {
		zero := 0
		p.LowStockThreshold = &zero
	} else if *p.LowStockThreshold < 0 || *p.LowStockThreshold > maxThreshold {
		return apperrors.Invalid("low_stock_threshold must be a whole number of 0 or more")
	}
	if p.CompositePrice == "" {
		p.CompositePrice = models.ZeroMoney
	} else {
		parsed, e := models.ParseMoney(string(p.CompositePrice))
		if e != nil {
			return apperrors.Invalid("composite_price must be a non-negative amount with at most two decimal places")
		}
		if parsed, e = models.EnforceStoredMoney(parsed); e != nil {
			return apperrors.Invalid("composite_price must be at most " + string(models.MaxStoredMoney))
		}
		p.CompositePrice = parsed
	}
	if p.UnitPrice != nil {
		parsed, e := models.ParseMoney(string(*p.UnitPrice))
		if e != nil {
			return apperrors.Invalid("unit_price must be a non-negative amount with at most two decimal places")
		}
		if parsed, e = models.EnforceStoredMoney(parsed); e != nil {
			return apperrors.Invalid("unit_price must be at most " + string(models.MaxStoredMoney))
		}
		p.UnitPrice = &parsed
	}
	var e error
	if p.Metadata, e = NewMetadata(p.Metadata); e != nil {
		return e
	}
	return s.write(ctx, func(r Store) error {
		if e := projectExists(ctx, r, p.ProjectID); e != nil {
			return e
		}
		if e := r.Create(ctx, p); e != nil {
			return e
		}
		parts := []models.Part{*p}
		if e := r.ResolvePrices(ctx, parts); e != nil {
			return e
		}
		*p = parts[0]
		return nil
	})
}
func (s *Service) CreateItem(ctx context.Context, i *models.InventoryItem) error {
	if i.PartID == uuid.Nil {
		return apperrors.Invalid("part_id is required")
	}
	i.SerialNumber = trimNullable(i.SerialNumber)
	i.ID = uuid.New()
	i.ArchivedAt = nil
	var e error
	if i.Metadata, e = NewMetadata(i.Metadata); e != nil {
		return e
	}
	return s.write(ctx, func(r Store) error {
		p, e := r.GetPart(ctx, i.PartID)
		if e != nil {
			return e
		}
		if !partSerialAware(p) {
			if i.SerialNumber != nil {
				return apperrors.Invalid("serial_number is not allowed for parts that do not track serial numbers")
			}
		}
		if i.ProjectID == nil {
			i.ProjectID = p.ProjectID
		} else if e := projectExists(ctx, r, i.ProjectID); e != nil {
			return e
		}
		return build(ctx, r, i.PartID, []*models.InventoryItem{i})
	})
}

// CreateItems adds count items of one part in a single transaction, each with
// a copy of the part's metadata. serials is empty or has one entry per item;
// a blank entry gets a generated serial number when the part is serial-aware.
func (s *Service) CreateItems(ctx context.Context, partID uuid.UUID, count int, serials []string) ([]models.InventoryItem, error) {
	if count < 1 || count > MaxNewItems {
		return nil, apperrors.Invalid(fmt.Sprintf("count must be between 1 and %d", MaxNewItems))
	}
	if len(serials) > 0 && len(serials) != count {
		return nil, apperrors.Invalid("serial_numbers must have one entry per item")
	}
	items := make([]*models.InventoryItem, count)
	e := s.write(ctx, func(r Store) error {
		p, e := r.GetPart(ctx, partID)
		if e != nil {
			return e
		}
		aware := partSerialAware(p)
		if !aware {
			for _, serial := range serials {
				if strings.TrimSpace(serial) != "" {
					return apperrors.Invalid("serial_numbers are not allowed for parts that do not track serial numbers")
				}
			}
		}
		for i := range items {
			item := &models.InventoryItem{ID: uuid.New(), PartID: partID, ProjectID: p.ProjectID, Metadata: p.Metadata}
			if aware {
				serial := newSerialNumber()
				if i < len(serials) && strings.TrimSpace(serials[i]) != "" {
					serial = strings.TrimSpace(serials[i])
				}
				item.SerialNumber = &serial
			}
			items[i] = item
		}
		return build(ctx, r, partID, items)
	})
	if e != nil {
		return nil, e
	}
	v := make([]models.InventoryItem, count)
	for i, item := range items {
		v[i] = *item
	}
	return v, nil
}

func partSerialAware(p *models.Part) bool {
	return p.SerialAware == nil || *p.SerialAware
}

// build creates items of a part and fills every BOM slot from available
// stock, so a composite item is complete from the start. It writes nothing
// when stock is short.
func build(ctx context.Context, r Store, partID uuid.UUID, items []*models.InventoryItem) error {
	slots, e := r.Components(ctx, partID)
	if e != nil {
		return e
	}
	need := map[uuid.UUID]int{}
	for _, slot := range slots {
		need[slot.ChildPartID] += slot.RequiredQuantity * len(items)
	}
	stock := map[uuid.UUID][]uuid.UUID{}
	for _, slot := range slots {
		child := slot.ChildPartID
		if _, done := stock[child]; done {
			continue
		}
		ids, e := r.AvailableItems(ctx, child, need[child])
		if e != nil {
			return e
		}
		if len(ids) < need[child] {
			return apperrors.Conflict(fmt.Sprintf("Not enough %s (%s) in stock: need %d, have %d", slot.ChildPart.Name, slot.ChildPart.SKU, need[child], len(ids)))
		}
		stock[child] = ids
	}
	installs := []*models.ItemComponent{}
	for _, item := range items {
		for _, slot := range slots {
			ids := stock[slot.ChildPartID]
			for _, child := range ids[:slot.RequiredQuantity] {
				installs = append(installs, newInstallation(item.ID, child, slot.ID, nil))
			}
			stock[slot.ChildPartID] = ids[slot.RequiredQuantity:]
		}
	}
	if e := r.Create(ctx, items); e != nil || len(installs) == 0 {
		return e
	}
	return r.Create(ctx, installs)
}

func newInstallation(parent, child, slot uuid.UUID, position *string) *models.ItemComponent {
	return &models.ItemComponent{ID: uuid.New(), ParentItemID: parent, ComponentItemID: child, PartComponentID: slot, Position: position, InstalledAt: time.Now().UTC(), BOMSnapshot: models.JSONMap{}}
}

// Replace swaps the item in an active installation for another available item
// of the same SKU. The old item returns to stock; history keeps both.
func (s *Service) Replace(ctx context.Context, parent, installation, child uuid.UUID) (v *models.ItemComponent, e error) {
	e = s.write(ctx, func(r Store) error {
		old, e := r.GetInstallation(ctx, installation)
		if e != nil {
			return e
		}
		if old.ParentItemID != parent || old.RemovedAt != nil {
			return apperrors.NotFound()
		}
		item, e := r.GetItem(ctx, child)
		if e != nil {
			return e
		}
		slot, e := r.GetComponent(ctx, old.PartComponentID)
		if e != nil {
			return e
		}
		if item.PartID != slot.ChildPartID {
			return &apperrors.Error{Status: 409, Code: "slot_mismatch", Message: "Items must match the exact parent and child SKUs of this BOM slot"}
		}
		if e := r.Remove(ctx, parent, installation); e != nil {
			return e
		}
		next := newInstallation(parent, child, old.PartComponentID, old.Position)
		if e := r.Create(ctx, next); e != nil {
			return e
		}
		v, e = r.GetInstallation(ctx, next.ID)
		return e
	})
	return
}

// bomLocked rejects BOM changes while the part has items: they were built to
// the current BOM and must keep matching it.
func bomLocked(ctx context.Context, r Store, partID uuid.UUID) error {
	locked, e := r.HasItems(ctx, partID)
	if e != nil {
		return e
	}
	if locked {
		return apperrors.Conflict("The BOM cannot change while this SKU has items in inventory")
	}
	return nil
}
func (s *Service) CreateComponent(ctx context.Context, parent uuid.UUID, c *models.PartComponent) error {
	if c.ChildPartID == uuid.Nil || strings.TrimSpace(c.Slot) == "" || c.RequiredQuantity < 1 || c.RequiredQuantity > maxQuantity {
		return apperrors.Invalid("child_part_id, slot, and positive required_quantity are required")
	}
	c.Slot = strings.TrimSpace(c.Slot)
	c.ID = uuid.New()
	c.ParentPartID = parent
	return s.write(ctx, func(r Store) error {
		if _, e := r.GetPart(ctx, parent); e != nil {
			return e
		}
		if _, e := r.GetPart(ctx, c.ChildPartID); e != nil {
			return e
		}
		if e := bomLocked(ctx, r, parent); e != nil {
			return e
		}
		return r.Create(ctx, c)
	})
}
func (s *Service) DeleteComponent(ctx context.Context, parent, id uuid.UUID) error {
	return s.write(ctx, func(r Store) error {
		c, e := r.GetComponent(ctx, id)
		if e != nil {
			return e
		}
		if c.ParentPartID != parent {
			return apperrors.NotFound()
		}
		if e := bomLocked(ctx, r, parent); e != nil {
			return e
		}
		// Otherwise the installation history's foreign key fails with a generic error
		if used, e := r.SlotUsed(ctx, id); e != nil || used {
			if e != nil {
				return e
			}
			return apperrors.Conflict(fmt.Sprintf("The %s slot has installation history, so it cannot be removed", c.Slot))
		}
		return r.DeleteComponent(ctx, id)
	})
}

// ArchivePart deletes a part together with all its items. The database
// rejects it while any of those items is installed elsewhere or the part is
// in another active BOM.
func (s *Service) ArchivePart(ctx context.Context, id uuid.UUID) error {
	return s.write(ctx, func(r Store) error {
		p, e := r.GetPart(ctx, id)
		if e != nil {
			return e
		}
		// Installed items always belong to such a BOM, so this names the blocker
		uses, e := r.ParentComponents(ctx, id)
		if e != nil {
			return e
		}
		for _, use := range uses {
			if use.ParentPart == nil || use.ParentPart.ArchivedAt != nil {
				continue
			}
			// A slot that ever held an item cannot be removed, so only deleting the parent unblocks this
			used, e := r.SlotUsed(ctx, use.ID)
			if e != nil {
				return e
			}
			if !used {
				used, e = r.HasItems(ctx, use.ParentPartID)
				if e != nil {
					return e
				}
			}
			if used {
				return apperrors.Conflict(fmt.Sprintf("%s is used in the BOM of %s; delete %s first", p.Name, use.ParentPart.Name, use.ParentPart.Name))
			}
			return apperrors.Conflict(fmt.Sprintf("%s is used in the BOM of %s; remove it there first", p.Name, use.ParentPart.Name))
		}
		if e := r.ArchivePartItems(ctx, id); e != nil {
			return e
		}
		return r.Archive(ctx, &models.Part{}, id)
	})
}

// ArchiveItem deletes an item. A composite item releases its components back
// to stock in the same transaction; an installed item must be released first.
func (s *Service) ArchiveItem(ctx context.Context, id uuid.UUID) error {
	return s.write(ctx, func(r Store) error {
		if _, e := r.GetItem(ctx, id); e != nil {
			return e
		}
		active, e := r.Installations(ctx, id, true)
		if e != nil {
			return e
		}
		for _, c := range active {
			if e := r.Remove(ctx, id, c.ID); e != nil {
				return e
			}
		}
		return r.Archive(ctx, &models.InventoryItem{}, id)
	})
}
func (s *Service) UpdatePart(ctx context.Context, id uuid.UUID, p map[string]any) (v *models.Part, e error) {
	if e = validatePatch(p, "sku name description metadata archived_at composite_price unit_price project_id specification_pdf_urls low_stock_threshold"); e != nil {
		return
	}
	e = s.write(ctx, func(r Store) error {
		if _, e := r.GetPart(ctx, id); e != nil {
			return e
		}
		if e := patchedProjectExists(ctx, r, p); e != nil {
			return e
		}
		if raw, ok := p["composite_price"]; ok {
			price, _ := raw.(models.Money)
			if price != models.ZeroMoney {
				slots, e := r.Components(ctx, id)
				if e != nil {
					return e
				}
				if len(slots) > 0 {
					return apperrors.Invalid("composite_price can only be set on parts without a bill of materials")
				}
			}
		}
		if e := r.Update(ctx, &models.Part{}, id, p); e != nil {
			return e
		}
		v, e = r.GetPart(ctx, id)
		if e != nil {
			return e
		}
		parts := []models.Part{*v}
		if e := r.ResolvePrices(ctx, parts); e != nil {
			return e
		}
		*v = parts[0]
		return nil
	})
	return
}
func (s *Service) UpdateItem(ctx context.Context, id uuid.UUID, p map[string]any) (v *models.InventoryItem, e error) {
	if e = validatePatch(p, "metadata archived_at project_id"); e != nil {
		return
	}
	e = s.write(ctx, func(r Store) error {
		i, e := r.GetItem(ctx, id)
		if e != nil {
			return e
		}
		if e := patchedProjectExists(ctx, r, p); e != nil {
			return e
		}
		// A deleted composite gave its components back, so it stays deleted
		if _, restore := p["archived_at"]; restore && i.ArchivedAt != nil {
			slots, e := r.Components(ctx, i.PartID)
			if e != nil {
				return e
			}
			if len(slots) > 0 {
				return apperrors.Conflict("A deleted composite item cannot be restored; add a new one instead")
			}
		}
		if e := r.Update(ctx, &models.InventoryItem{}, id, p); e != nil {
			return e
		}
		v, e = r.GetItem(ctx, id)
		return e
	})
	return
}
func (s *Service) UpdateComponent(ctx context.Context, parent, id uuid.UUID, p map[string]any) (v *models.PartComponent, e error) {
	if e = validatePatch(p, "slot required_quantity child_part_id"); e != nil {
		return
	}
	e = s.write(ctx, func(r Store) error {
		c, e := r.GetComponent(ctx, id)
		if e != nil {
			return e
		}
		if c.ParentPartID != parent {
			return apperrors.NotFound()
		}
		if child, ok := p["child_part_id"].(string); ok {
			if _, e := r.GetPart(ctx, uuid.MustParse(child)); e != nil {
				return e
			}
		}
		if e := bomLocked(ctx, r, parent); e != nil {
			return e
		}
		if e = r.Update(ctx, &models.PartComponent{}, id, p); e != nil {
			return e
		}
		v, e = r.GetComponent(ctx, id)
		return e
	})
	return
}
func validatePatch(p map[string]any, allowed string) error {
	for k, v := range p {
		if !strings.Contains(" "+allowed+" ", " "+k+" ") {
			return apperrors.Invalid("Field is not editable: " + k)
		}
		switch k {
		case "archived_at":
			if v != nil {
				return apperrors.Invalid("archived_at can only be null to restore")
			}
		case "metadata":
			m, ok := v.(map[string]any)
			if !ok {
				return apperrors.Invalid("metadata must be an object")
			}
			if e := ValidateMetadata(m); e != nil {
				return e
			}
			p[k] = models.JSONMap(m)
		case "required_quantity":
			n, ok := wholeNumber(v)
			if !ok || n < 1 || n > maxQuantity {
				return apperrors.Invalid("required_quantity must be a positive integer")
			}
			p[k] = int(n)
		case "low_stock_threshold":
			n, ok := wholeNumber(v)
			if !ok || n < 0 || n > maxThreshold {
				return apperrors.Invalid("low_stock_threshold must be a whole number of 0 or more")
			}
			p[k] = int(n)
		case "composite_price":
			if v == nil {
				p[k] = models.ZeroMoney
				continue
			}
			m, err := models.StoredMoneyFrom(v)
			if err != nil {
				return apperrors.Invalid("composite_price must be a non-negative amount with at most two decimal places, at most " + string(models.MaxStoredMoney))
			}
			p[k] = m
		case "unit_price":
			if v == nil {
				p[k] = nil
				continue
			}
			m, err := models.StoredMoneyFrom(v)
			if err != nil {
				return apperrors.Invalid("unit_price must be a non-negative amount with at most two decimal places, at most " + string(models.MaxStoredMoney))
			}
			p[k] = m
		case "project_id":
			if v == nil {
				continue
			}
			t, _ := v.(string)
			pid, err := uuid.Parse(t)
			if err != nil {
				return apperrors.Invalid("project_id must be a project id or null")
			}
			p[k] = pid
		case "description", "serial_number", "image_url":
			if v == nil {
				continue
			}
			t, ok := v.(string)
			if !ok {
				return apperrors.Invalid(k + " must be a string or null")
			}
			if t = strings.TrimSpace(t); t == "" {
				p[k] = nil
			} else {
				p[k] = t
			}
		case "specification_pdf_urls":
			if v == nil {
				p[k] = nil
				continue
			}
			raw, ok := v.([]any)
			if !ok {
				return apperrors.Invalid("specification_pdf_urls must be an array of strings or null")
			}
			urls := make([]string, len(raw))
			for i, item := range raw {
				t, ok := item.(string)
				if !ok {
					return apperrors.Invalid("specification_pdf_urls must be an array of strings or null")
				}
				urls[i] = t
			}
			normalized, err := normalizeSpecificationPDFs(urls)
			if err != nil {
				return err
			}
			if normalized == nil {
				p[k] = nil
			} else {
				p[k] = normalized
			}
		default:
			t, ok := v.(string)
			if !ok || strings.TrimSpace(t) == "" {
				return apperrors.Invalid(k + " must be a nonempty string")
			}
			t = strings.TrimSpace(t)
			p[k] = t
			if k == "child_part_id" {
				if _, e := uuid.Parse(t); e != nil {
					return apperrors.Invalid("Invalid child_part_id")
				}
			}
		}
	}
	return nil
}

// NewMetadata fills fields missing from m with their schema defaults and
// validates the result; it is the metadata a create stores.
func NewMetadata(m map[string]any) (models.JSONMap, error) {
	full := schema.WithDefaults(m)
	return full, ValidateMetadata(full)
}

// ValidateMetadata checks metadata against schema/metadata.schema.json and
// reports each invalid key in the error details.
func ValidateMetadata(m map[string]any) error {
	e := schema.ValidateMetadata(m)
	var se *schema.Error
	if !errors.As(e, &se) {
		return e
	}
	details := make([]apperrors.Detail, len(se.Fields))
	for i, f := range se.Fields {
		details[i] = apperrors.Detail{Field: f.Field, Message: f.Message}
	}
	return &apperrors.Error{Status: 400, Code: "invalid_request", Message: se.Error(), Details: details}
}
func DecodeObject(body []byte, target any) error {
	var p map[string]json.RawMessage
	if e := json.Unmarshal(body, &p); e != nil || p == nil {
		return apperrors.Invalid("Body must be a JSON object")
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	if e := dec.Decode(target); e != nil {
		return apperrors.Invalid("Invalid JSON body")
	}
	return nil
}

func trimNullable(p *string) *string {
	if p == nil {
		return nil
	}
	s := strings.TrimSpace(*p)
	if s == "" {
		return nil
	}
	return &s
}

// normalizeSpecificationPDFs trims each URL, rejects blanks and more than
// MaxSpecificationPDFs entries, and stores an empty list as null.
func normalizeSpecificationPDFs(urls []string) (models.StringSlice, error) {
	if len(urls) == 0 {
		return nil, nil
	}
	if len(urls) > models.MaxSpecificationPDFs {
		return nil, apperrors.Invalid(fmt.Sprintf("specification_pdf_urls may have at most %d URLs", models.MaxSpecificationPDFs))
	}
	out := make(models.StringSlice, 0, len(urls))
	for _, u := range urls {
		u = strings.TrimSpace(u)
		if u == "" {
			return nil, apperrors.Invalid("specification_pdf_urls entries must be nonempty strings")
		}
		out = append(out, u)
	}
	return out, nil
}
