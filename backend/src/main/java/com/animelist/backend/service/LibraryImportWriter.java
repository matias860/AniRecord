package com.animelist.backend.service;

import com.animelist.backend.dto.anilist.*;
import com.animelist.backend.dto.library.LibraryImportResponse;
import com.animelist.backend.entity.*;
import com.animelist.backend.enums.MediaType;
import com.animelist.backend.repository.*;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Objects;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class LibraryImportWriter {
    public record BatchResult(int processed, int created, int updated) {}
    public record FavoriteResult(int created, int characters, int staff) {}
    private final LibraryEntryRepository library;
    private final MediaRepository media;
    private final AppUserRepository users;
    private final PersonFavoriteRepository favorites;
    private final TransactionTemplate transactions;

    @Autowired
    public LibraryImportWriter(LibraryEntryRepository library, MediaRepository media,
            AppUserRepository users, PersonFavoriteRepository favorites, PlatformTransactionManager transactionManager) {
        this.library = library;
        this.media = media;
        this.users = users;
        this.favorites = favorites;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    LibraryImportWriter(LibraryEntryRepository library, MediaRepository media,
            AppUserRepository users, PersonFavoriteRepository favorites) {
        this.library = library;
        this.media = media;
        this.users = users;
        this.favorites = favorites;
        this.transactions = null;
    }

    public LibraryImportResponse apply(Long userId, AniListLibraryExport externalLibrary,
            List<AniListPersonFavorite> externalFavorites) {
        int created = 0, updated = 0, anime = 0, manga = 0, characters = 0, staff = 0;
        List<AniListLibraryItem> allEntries = externalLibrary.entries();
        for (int from = 0; from < allEntries.size(); from += 50) {
            List<AniListLibraryItem> batch = allEntries.subList(from, Math.min(from + 50, allEntries.size()));
            BatchResult result = inTransaction(() -> applyAutomaticBatch(userId, batch));
            created += result.created();
            updated += result.updated();
        }
        for (AniListLibraryItem item : allEntries) {
            if (item.media().mediaType() == MediaType.ANIME) anime++; else manga++;
        }
        FavoriteResult favoriteResult = inTransaction(() -> completeInternal(userId, externalLibrary, externalFavorites));
        characters = favoriteResult.characters(); staff = favoriteResult.staff();
        return new LibraryImportResponse(externalLibrary.username(), anime + manga, anime, manga, created, updated,
                characters + staff, characters, staff);
    }

    private BatchResult applyAutomaticBatch(Long userId, List<AniListLibraryItem> items) {
        AppUser profile = users.findById(userId).orElseThrow();
        List<Integer> ids = items.stream().map(item -> item.media().anilistId()).distinct().toList();
        Map<Integer, LibraryEntry> localEntries = library.findAllForUpdateByUserIdAndMediaAnilistIdIn(userId, ids).stream()
                .collect(Collectors.toMap(entry -> entry.getMedia().getAnilistId(), entry -> entry));
        Map<Integer, Media> localMedia = media.findAllByAnilistIdIn(ids).stream()
                .collect(Collectors.toMap(Media::getAnilistId, item -> item));
        List<Media> mediaToSave = new java.util.ArrayList<>();
        List<LibraryEntry> entriesToSave = new java.util.ArrayList<>();
        int created = 0, updated = 0;
        for (AniListLibraryItem item : items) {
            int id = item.media().anilistId();
            LibraryEntry existing = localEntries.get(id);
            Media target = existing == null ? localMedia.computeIfAbsent(id, ignored -> new Media()) : existing.getMedia();
            copyExternalMedia(item.media(), target);
            mediaToSave.add(target);
            if (existing == null) {
                LibraryEntry entry = new LibraryEntry();
                entry.setMedia(target);
                entry.setUser(profile);
                copyTracking(item, entry);
                entriesToSave.add(entry);
                created++;
            } else {
                // Automatic imports refresh public media data but preserve AniRecord tracking.
                updated++;
            }
        }
        media.saveAll(mediaToSave);
        library.saveAll(entriesToSave);
        return new BatchResult(items.size(), created, updated);
    }

    private <T> T inTransaction(java.util.concurrent.Callable<T> work) {
        if (transactions == null) {
            try { return work.call(); } catch (RuntimeException exception) { throw exception; }
            catch (Exception exception) { throw new IllegalStateException(exception); }
        }
        return transactions.execute(status -> {
            try { return work.call(); } catch (RuntimeException exception) { throw exception; }
            catch (Exception exception) { throw new IllegalStateException(exception); }
        });
    }

    @Transactional
    public BatchResult applyBatch(Long userId, List<AniListLibraryItem> items,
            Map<Integer, AniListImportService.LocalState> expectedBefore) {
        AppUser profile = users.findById(userId).orElseThrow();
        List<Integer> anilistIds = items.stream().map(item -> item.media().anilistId()).distinct().toList();
        Map<Integer, LibraryEntry> localEntries = library
                .findAllForUpdateByUserIdAndMediaAnilistIdIn(userId, anilistIds).stream()
                .collect(Collectors.toMap(entry -> entry.getMedia().getAnilistId(), entry -> entry));
        Map<Integer, Media> localMedia = media.findAllByAnilistIdIn(anilistIds).stream()
                .collect(Collectors.toMap(Media::getAnilistId, item -> item));
        List<Media> mediaToSave = new java.util.ArrayList<>();
        List<LibraryEntry> entriesToSave = new java.util.ArrayList<>();
        int created = 0;
        int updated = 0;
        for (AniListLibraryItem item : items) {
            int anilistId = item.media().anilistId();
            LibraryEntry existing = localEntries.get(anilistId);
            AniListImportService.LocalState expected = expectedBefore.get(anilistId);
            if (existing == null && expected != null || existing != null && !sameState(existing, expected)) {
                throw new com.animelist.backend.exception.BusinessException(
                        item.media().title() + ": la biblioteca cambió durante la sincronización. Iníciala de nuevo.");
            }
            if (existing == null) {
                Media importedMedia = localMedia.computeIfAbsent(anilistId, ignored -> new Media());
                copyExternalMedia(item.media(), importedMedia);
                mediaToSave.add(importedMedia);
                LibraryEntry entry = new LibraryEntry();
                entry.setMedia(importedMedia);
                entry.setUser(profile);
                copyTracking(item, entry);
                entriesToSave.add(entry);
                created++;
            } else {
                copyExternalMedia(item.media(), existing.getMedia());
                mediaToSave.add(existing.getMedia());
                copyTracking(item, existing);
                entriesToSave.add(existing);
                updated++;
            }
        }
        media.saveAll(mediaToSave);
        library.saveAll(entriesToSave);
        return new BatchResult(items.size(), created, updated);
    }

    @Transactional
    public FavoriteResult complete(Long userId, AniListLibraryExport externalLibrary,
            List<AniListPersonFavorite> externalFavorites) {
        return completeInternal(userId, externalLibrary, externalFavorites);
    }

    private FavoriteResult completeInternal(Long userId, AniListLibraryExport externalLibrary,
            List<AniListPersonFavorite> externalFavorites) {
        AppUser profile = users.findById(userId).orElseThrow();
        FavoriteResult favoriteResult = mergeFavorites(profile, externalFavorites);
        int created = favoriteResult.created(), characters = favoriteResult.characters(), staff = favoriteResult.staff();
        if (profile.getLastAniListSyncAt() == null) {
            profile.setDisplayName(externalLibrary.username()); profile.setAvatarUrl(externalLibrary.avatarUrl());
            profile.setBannerUrl(externalLibrary.bannerUrl());
        }
        profile.setLastAniListSyncAt(LocalDateTime.now());
        users.save(profile);
        return new FavoriteResult(created, characters, staff);
    }

    private FavoriteResult mergeFavorites(AppUser profile, List<AniListPersonFavorite> externalFavorites) {
        Map<String, PersonFavorite> existing = favorites.findAllByUserIdOrderByCreatedAtDesc(profile.getId()).stream()
                .collect(Collectors.toMap(item -> item.getPersonType().name() + ":" + item.getAnilistId(), item -> item));
        // Missing remote favorites are retained locally, after the imported ordered set.
        existing.values().forEach(item -> item.setAnilistFavoriteOrder(null));
        int characters = 0, staff = 0;
        for (AniListPersonFavorite item : externalFavorites) {
            String key = item.personType().name() + ":" + item.anilistId();
            PersonFavorite favorite = existing.get(key);
            if (favorite == null) {
                favorite = new PersonFavorite();
                favorite.setUser(profile); favorite.setAnilistId(item.anilistId()); favorite.setPersonType(item.personType());
                favorite.setName(item.name()); favorite.setNativeName(item.nativeName()); favorite.setImageUrl(item.imageUrl());
                existing.put(key, favorite);
                if (item.personType() == com.animelist.backend.enums.PersonType.CHARACTER) characters++; else staff++;
            }
            favorite.setAnilistFavoriteOrder(item.favoriteOrder());
        }
        // Persist the complete snapshot explicitly. Besides updating AniList positions,
        // this also clears the imported position from favorites that now only exist locally.
        favorites.saveAll(existing.values());
        favorites.flush();
        return new FavoriteResult(characters + staff, characters, staff);
    }

    private static void copyTracking(AniListLibraryItem item, LibraryEntry entry) {
        entry.setProgress(item.progress());
        entry.setPersonalScore(item.personalScore());
        entry.setRewatchCount(item.rewatchCount());
        entry.setTrackingStatus(item.trackingStatus());
        entry.setStartedAt(item.startedAt());
        entry.setCompletedAt(item.completedAt());
    }

    private static boolean sameState(LibraryEntry entry, AniListImportService.LocalState expected) {
        if (expected == null) return false;
        return Objects.equals(entry.getProgress(), expected.progress())
                && sameScore(entry.getPersonalScore(), expected.score())
                && Objects.equals(entry.getRewatchCount(), expected.repeats())
                && entry.getTrackingStatus() == expected.status()
                && Objects.equals(entry.getStartedAt(), expected.startedAt())
                && Objects.equals(entry.getCompletedAt(), expected.completedAt());
    }

    private static boolean sameScore(java.math.BigDecimal left, java.math.BigDecimal right) {
        if (left == null || right == null) return left == right;
        return left.compareTo(right) == 0;
    }

    private void copyExternalMedia(AniListMediaResponse source, Media target) {
        target.setAnilistId(source.anilistId()); target.setMediaType(source.mediaType()); target.setMediaFormat(source.mediaFormat());
        target.setCountryOfOrigin(source.countryOfOrigin()); target.setTitle(source.title()); target.setRomajiTitle(source.romajiTitle());
        target.setEnglishTitle(source.englishTitle()); target.setNativeTitle(source.nativeTitle());
        target.setAdultContent(Boolean.TRUE.equals(source.adultContent()));
        target.setCoverImage(source.coverImage()); target.setBannerImage(source.bannerImage()); target.setSynopsis(source.synopsis());
        target.setGenres(source.genres() == null ? null : String.join("|", source.genres()));
        target.setTags(source.tags() == null ? null : source.tags().stream().map(tag -> tag.name()).collect(Collectors.joining("|")));
        target.setTotalUnits(source.totalUnits()); target.setReleaseStartDate(source.releaseStartDate());
        target.setReleaseEndDate(source.releaseEndDate()); target.setReleaseStatus(source.releaseStatus());
        target.setReleaseSeason(source.releaseSeason()); target.setReleaseYear(source.releaseYear());
        target.setLastSyncedAt(LocalDateTime.now());
    }
}
