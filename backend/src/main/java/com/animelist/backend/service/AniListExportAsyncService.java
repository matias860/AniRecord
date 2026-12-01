package com.animelist.backend.service;

import com.animelist.backend.enums.MediaType;
import com.animelist.backend.entity.AppUser;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/** Runs AniList's deliberately throttled export flow outside Tomcat request threads. */
@Service
public class AniListExportAsyncService {
    private final AniListExportService exports;

    public AniListExportAsyncService(AniListExportService exports) {
        this.exports = exports;
    }

    @Async("anilistExportExecutor")
    public CompletableFuture<AniListExportService.Preview> preview(AppUser user, MediaType mediaType) {
        return CompletableFuture.completedFuture(exports.preview(user, mediaType));
    }

    @Async("anilistExportExecutor")
    public CompletableFuture<Void> apply(AppUser user, UUID planId, Long entryId) {
        exports.apply(user, planId, entryId);
        return CompletableFuture.completedFuture(null);
    }
}
