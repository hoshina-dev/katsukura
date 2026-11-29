package repositories

import (
	"context"

	"github.com/google/uuid"
	"github.com/hoshina-dev/katsukura/internal/models"
	"gorm.io/gorm"
)

func (r *Repository) GetProject(ctx context.Context, id uuid.UUID) (*models.Project, error) {
	return first[models.Project](ctx, r.db, id)
}

func (r *Repository) Projects(ctx context.Context) ([]models.Project, error) {
	v := []models.Project{}
	return v, r.db.WithContext(ctx).Order("lower(name), id").Find(&v).Error
}

func (r *Repository) DeleteProject(ctx context.Context, id uuid.UUID) error {
	res := r.db.WithContext(ctx).Delete(&models.Project{}, "id = ?", id)
	if res.Error == nil && res.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return res.Error
}

// ProjectCounts counts active parts and items per project; the uuid.Nil key is General.
func (r *Repository) ProjectCounts(ctx context.Context) (map[uuid.UUID][2]int64, error) {
	var rows []struct {
		ProjectID *uuid.UUID
		Parts     int64
		Items     int64
	}
	e := r.db.WithContext(ctx).Raw(`SELECT project_id, sum(parts) AS parts, sum(items) AS items FROM (
	SELECT project_id, count(*) AS parts, 0 AS items FROM parts WHERE archived_at IS NULL GROUP BY project_id
	UNION ALL
	SELECT project_id, 0, count(*) FROM inventory_items WHERE archived_at IS NULL GROUP BY project_id
	) c GROUP BY project_id`).Scan(&rows).Error
	counts := make(map[uuid.UUID][2]int64, len(rows))
	for _, row := range rows {
		key := uuid.Nil
		if row.ProjectID != nil {
			key = *row.ProjectID
		}
		counts[key] = [2]int64{row.Parts, row.Items}
	}
	return counts, e
}

// projectScope filters rows of table by models.Filter.Project.
func projectScope(q *gorm.DB, table, project string) *gorm.DB {
	switch project {
	case "":
		return q
	case models.ProjectNone:
		return q.Where(table + ".project_id IS NULL")
	}
	return q.Where(table+".project_id = ?", project)
}
