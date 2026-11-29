package handlers

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"mime/multipart"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/hoshina-dev/katsukura/internal/apperrors"
)

const maxImageBytes = 1 << 20
const maxPDFBytes = 10 << 20

var imageTypes = map[string]struct{}{
	"image/jpeg": {},
	"image/png":  {},
	"image/webp": {},
}

// FileStore saves part images and specification PDFs and returns their public URLs.
type FileStore interface {
	UploadImage(ctx context.Context, filename, contentType string, data []byte) (string, error)
	UploadPDF(ctx context.Context, filename string, data []byte) (string, error)
}

// readUpload returns the multipart "file" field, its content type and bytes.
func readUpload(c *fiber.Ctx, store FileStore, max int64, tooLarge string) (*multipart.FileHeader, string, []byte, error) {
	if store == nil {
		return nil, "", nil, &apperrors.Error{Status: 503, Code: "storage_unconfigured", Message: "File storage is not configured"}
	}
	file, err := c.FormFile("file")
	if err != nil {
		return nil, "", nil, apperrors.Invalid("No file was received")
	}
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(file.Header.Get("Content-Type"), ";")[0]))
	if file.Size > max {
		return nil, "", nil, apperrors.Invalid(file.Filename + " is larger than " + tooLarge)
	}
	opened, err := file.Open()
	if err != nil {
		return nil, "", nil, err
	}
	defer opened.Close()
	data, err := io.ReadAll(io.LimitReader(opened, max+1))
	if err != nil {
		return nil, "", nil, err
	}
	if len(data) == 0 {
		return nil, "", nil, apperrors.Invalid("No file was received")
	}
	if int64(len(data)) > max {
		return nil, "", nil, apperrors.Invalid(file.Filename + " is larger than " + tooLarge)
	}
	return file, contentType, data, nil
}

// UploadImage accepts one multipart file field named "file".
func UploadImage(store FileStore) fiber.Handler {
	return func(c *fiber.Ctx) error {
		file, contentType, data, err := readUpload(c, store, maxImageBytes, "1 MB")
		if err != nil {
			return err
		}
		if _, ok := imageTypes[contentType]; !ok {
			return apperrors.Invalid(file.Filename + ": use a JPEG, PNG or WebP image")
		}
		url, err := store.UploadImage(c.UserContext(), file.Filename, contentType, data)
		if err != nil {
			slog.Error("image upload failed", "error", err)
			return &apperrors.Error{Status: 502, Code: "upload_failed", Message: "Image could not be uploaded to storage"}
		}
		return c.JSON(fiber.Map{"url": url})
	}
}

// UploadPDF accepts one multipart PDF field named "file", checked by its header bytes.
func UploadPDF(store FileStore) fiber.Handler {
	return func(c *fiber.Ctx) error {
		file, _, data, err := readUpload(c, store, maxPDFBytes, "10 MB")
		if err != nil {
			return err
		}
		if !bytes.HasPrefix(data, []byte("%PDF-")) {
			return apperrors.Invalid(file.Filename + " is not a PDF")
		}
		url, err := store.UploadPDF(c.UserContext(), file.Filename, data)
		if err != nil {
			slog.Error("PDF upload failed", "error", err)
			return &apperrors.Error{Status: 502, Code: "upload_failed", Message: "PDF could not be uploaded to storage"}
		}
		return c.JSON(fiber.Map{"url": url})
	}
}
