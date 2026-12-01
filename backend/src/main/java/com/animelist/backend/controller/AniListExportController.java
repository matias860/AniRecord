package com.animelist.backend.controller;

import com.animelist.backend.service.AniListExportService;
import com.animelist.backend.service.AniListExportAsyncService;
import com.animelist.backend.service.CurrentUserService;
import com.animelist.backend.enums.MediaType;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/library/export/anilist")
public class AniListExportController {
    private final AniListExportAsyncService service;
    private final CurrentUserService currentUser;
    public AniListExportController(AniListExportAsyncService service, CurrentUserService currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping("/preview")
    public java.util.concurrent.CompletableFuture<AniListExportService.Preview> preview(
            @RequestParam(defaultValue = "ANIME") MediaType type) { return service.preview(currentUser.require(), type); }

    @PostMapping("/{planId}/entries/{entryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public java.util.concurrent.CompletableFuture<Void> apply(@PathVariable UUID planId, @PathVariable Long entryId) {
        return service.apply(currentUser.require(), planId, entryId);
    }
}
