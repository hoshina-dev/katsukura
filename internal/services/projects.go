package services

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/hoshina-dev/katsukura/internal/apperrors"
	"github.com/hoshina-dev/katsukura/internal/models"
	"gorm.io/gorm"
)

func (s *Service) Projects(ctx context.Context) (models.ProjectList, error) {
	return read(ctx, s, func(r Store) (models.ProjectList, error) {
		v := models.ProjectList{}
		projects, e := r.Projects(ctx)
		if e != nil {
			return v, e
		}
		counts, e := r.ProjectCounts(ctx)
		if e != nil {
			return v, e
		}
		for i := range projects {
			c := counts[projects[i].ID]
			projects[i].PartCount, projects[i].ItemCount = c[0], c[1]
		}
		general := counts[uuid.Nil]
		v.Data = projects
		v.General.PartCount, v.General.ItemCount = general[0], general[1]
		return v, nil
	})
}

func (s *Service) Project(ctx context.Context, id uuid.UUID) (*models.Project, error) {
	return read(ctx, s, func(r Store) (*models.Project, error) { return projectWithCounts(ctx, r, id) })
}

func projectWithCounts(ctx context.Context, r Store, id uuid.UUID) (*models.Project, error) {
	p, e := r.GetProject(ctx, id)
	if e != nil {
		return nil, e
	}
	counts, e := r.ProjectCounts(ctx)
	if e != nil {
		return nil, e
	}
	p.PartCount, p.ItemCount = counts[id][0], counts[id][1]
	return p, nil
}

func (s *Service) CreateProject(ctx context.Context, p *models.Project) error {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" {
		return apperrors.Invalid("name is required")
	}
	p.ID = uuid.New()
	p.Description = trimNullable(p.Description)
	p.ImageURL = trimNullable(p.ImageURL)
	return s.write(ctx, func(r Store) error { return r.Create(ctx, p) })
}

func (s *Service) UpdateProject(ctx context.Context, id uuid.UUID, p map[string]any) (v *models.Project, e error) {
	if e = validatePatch(p, "name description image_url"); e != nil {
		return
	}
	e = s.write(ctx, func(r Store) error {
		if _, e := r.GetProject(ctx, id); e != nil {
			return e
		}
		if e := r.Update(ctx, &models.Project{}, id, p); e != nil {
			return e
		}
		v, e = projectWithCounts(ctx, r, id)
		return e
	})
	return
}

// DeleteProject moves the project's parts and items to General.
func (s *Service) DeleteProject(ctx context.Context, id uuid.UUID) error {
	return s.write(ctx, func(r Store) error { return r.DeleteProject(ctx, id) })
}

func projectExists(ctx context.Context, r Store, id *uuid.UUID) error {
	if id == nil {
		return nil
	}
	_, e := r.GetProject(ctx, *id)
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return apperrors.Invalid("project_id does not match a project")
	}
	return e
}

// patchedProjectExists checks a project_id already parsed by validatePatch.
func patchedProjectExists(ctx context.Context, r Store, p map[string]any) error {
	id, ok := p["project_id"].(uuid.UUID)
	if !ok {
		return nil
	}
	return projectExists(ctx, r, &id)
}
